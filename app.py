from flask import Flask, request, jsonify, send_from_directory, send_file, redirect
from flask_sqlalchemy import SQLAlchemy
from flask_cors import CORS
from flask_jwt_extended import JWTManager, create_access_token, jwt_required, get_jwt_identity
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename
from datetime import datetime, timedelta
from sqlalchemy import func
import os
from dotenv import load_dotenv
import json
import base64
import uuid
from ai_scoring import scoring_service
from tencent_asr import recognize_audio_for_checkin
from storage import upload_to_cloudinary, is_cloudinary_configured, get_cloudinary_url, download_from_cloudinary

# 加载环境变量
load_dotenv()

app = Flask(__name__)
app.config['SECRET_KEY'] = os.getenv('SECRET_KEY', 'your-secret-key-here')
app.config['SQLALCHEMY_DATABASE_URI'] = os.getenv('DATABASE_URL', 'sqlite:///guoxue.db')
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
app.config['JWT_SECRET_KEY'] = os.getenv('JWT_SECRET_KEY', 'jwt-secret-string')
app.config['JWT_ACCESS_TOKEN_EXPIRES'] = timedelta(days=7)

# 生产环境数据库连接池配置（仅对 MySQL 等服务器数据库生效）
if 'mysql' in app.config['SQLALCHEMY_DATABASE_URI'] or 'postgresql' in app.config['SQLALCHEMY_DATABASE_URI']:
    app.config['SQLALCHEMY_ENGINE_OPTIONS'] = {
        'pool_size': int(os.getenv('SQLALCHEMY_POOL_SIZE', 10)),
        'max_overflow': int(os.getenv('SQLALCHEMY_MAX_OVERFLOW', 20)),
        'pool_timeout': int(os.getenv('SQLALCHEMY_POOL_TIMEOUT', 30)),
        'pool_recycle': int(os.getenv('SQLALCHEMY_POOL_RECYCLE', 3600)),
        'pool_pre_ping': True,  # 连接前测试连接是否有效
    }

# 音频文件上传配置
UPLOAD_FOLDER = 'uploads/audio'
ALLOWED_EXTENSIONS = {'wav', 'mp3', 'webm', 'm4a', 'ogg'}
app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
app.config['MAX_CONTENT_LENGTH'] = 50 * 1024 * 1024  # 50MB max file size

# 确保上传目录存在
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

# 初始化扩展
db = SQLAlchemy(app)
CORS(app)
jwt = JWTManager(app)

# JWT错误处理器
@jwt.expired_token_loader
def expired_token_callback(jwt_header, jwt_payload):
    return jsonify({
        'error': 'token_expired',
        'message': '登录已过期，请重新登录'
    }), 401

@jwt.invalid_token_loader
def invalid_token_callback(error):
    return jsonify({
        'error': 'invalid_token',
        'message': 'Token验证失败，请重新登录'
    }), 422

@jwt.unauthorized_loader
def missing_token_callback(error):
    return jsonify({
        'error': 'authorization_required',
        'message': '请先登录'
    }), 401

@jwt.revoked_token_loader
def revoked_token_callback(jwt_header, jwt_payload):
    return jsonify({
        'error': 'token_revoked',
        'message': 'Token已被撤销，请重新登录'
    }), 401

# 数据库模型
class User(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password_hash = db.Column(db.String(120), nullable=False)
    role = db.Column(db.String(20), nullable=False)  # 'student', 'teacher', 'parent'
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    # 关系
    checkins = db.relationship('Checkin', backref='user', lazy=True)
    courses = db.relationship('Course', backref='teacher', lazy=True)

class Course(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(200), nullable=False)
    content = db.Column(db.Text, nullable=False)
    main_text = db.Column(db.Text)  # 主要诵读内容
    explanation = db.Column(db.Text)  # 解释说明文本
    audio_url = db.Column(db.String(500))
    teacher_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    is_active = db.Column(db.Boolean, default=True)
    
    # 关系
    checkins = db.relationship('Checkin', backref='course', lazy=True)

class Checkin(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    course_id = db.Column(db.Integer, db.ForeignKey('course.id'), nullable=False)
    audio_file = db.Column(db.String(500))
    score = db.Column(db.Float)
    feedback = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    # 评分详情 - 原有维度
    pronunciation_score = db.Column(db.Float)
    fluency_score = db.Column(db.Float)
    completeness_score = db.Column(db.Float)
    
    # 新增评分维度
    accuracy_score = db.Column(db.Float)  # 发音准确度
    emotion_score = db.Column(db.Float)   # 情感表达
    rhythm_score = db.Column(db.Float)    # 节奏韵律
    
    # 语音识别结果
    recognition_text = db.Column(db.Text)  # 识别出的文本
    recognition_confidence = db.Column(db.Float)  # 识别置信度
    
    # AI评语
    ai_comment = db.Column(db.Text)  # AI生成的个性化评语

class CourseAssignment(db.Model):
    """课程作业/任务安排表"""
    id = db.Column(db.Integer, primary_key=True)
    course_id = db.Column(db.Integer, db.ForeignKey('course.id'), nullable=False)
    student_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    teacher_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    
    # 任务信息
    title = db.Column(db.String(200), nullable=False)  # 任务标题
    description = db.Column(db.Text)  # 任务描述
    
    # 时间安排
    assigned_at = db.Column(db.DateTime, default=datetime.utcnow)  # 布置时间
    start_time = db.Column(db.DateTime)  # 开始时间
    due_time = db.Column(db.DateTime)  # 截止时间
    
    # 状态
    status = db.Column(db.String(20), default='pending')  # pending(待完成), completed(已完成), overdue(已逾期)
    completed_at = db.Column(db.DateTime)  # 完成时间
    
    # 关联的打卡记录
    checkin_id = db.Column(db.Integer, db.ForeignKey('checkin.id'))
    
    # 补打卡标记
    is_makeup = db.Column(db.Boolean, default=False)  # 是否为补打卡
    
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    # 关系
    course = db.relationship('Course', backref='assignments', lazy=True)
    student = db.relationship('User', foreign_keys=[student_id], backref='received_assignments', lazy=True)
    teacher = db.relationship('User', foreign_keys=[teacher_id], backref='created_assignments', lazy=True)
    checkin = db.relationship('Checkin', backref='assignment', lazy=True)

class Achievement(db.Model):
    """成就系统表"""
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    achievement_key = db.Column(db.String(50), nullable=False)  # 成就标识符，如 'first_checkin'
    unlocked_at = db.Column(db.DateTime, default=datetime.utcnow)  # 解锁时间
    
    # 关系
    user = db.relationship('User', backref='achievements', lazy=True)
    
    # 唯一约束：每个用户每种成就只能获得一次
    __table_args__ = (db.UniqueConstraint('user_id', 'achievement_key', name='unique_user_achievement'),)

# 辅助函数
def allowed_file(filename):
    """检查文件扩展名是否允许"""
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

def save_audio_file(audio_data_base64, user_id, course_id):
    """
    保存音频文件到云存储（Cloudinary）或本地
    
    Args:
        audio_data_base64: Base64编码的音频数据（可能包含data:audio/wav;base64,前缀）
        user_id: 用户ID
        course_id: 课程ID
    
    Returns:
        保存的文件路径（相对路径）或 Cloudinary public_id
    """
    try:
        # 移除Base64前缀（如果有）
        if ',' in audio_data_base64:
            audio_data_base64 = audio_data_base64.split(',')[1]
        
        # 解码Base64数据
        audio_bytes = base64.b64decode(audio_data_base64)
        
        # 生成唯一文件名
        timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
        unique_id = str(uuid.uuid4())[:8]
        filename = f"user{user_id}_course{course_id}_{timestamp}_{unique_id}.wav"
        
        # 优先使用 Cloudinary（如果已配置）
        if is_cloudinary_configured():
            try:
                result = upload_to_cloudinary(
                    audio_bytes,
                    folder='audio',
                    filename=filename,
                    resource_type='raw'  # 音频文件使用 raw 类型
                )
                
                if result and result.get('public_id'):
                    # 返回 Cloudinary 的 public_id，格式：audio/public_id
                    # 实际存储格式为：audio/public_id.format
                    return f"audio/{result.get('public_id')}"
                else:
                    print("Cloudinary 上传失败，回退到本地存储")
            except Exception as e:
                print(f"Cloudinary 上传错误: {e}，回退到本地存储")
        
        # 回退到本地存储
        filepath = os.path.join(UPLOAD_FOLDER, filename)
        
        # 确保目录存在
        os.makedirs(UPLOAD_FOLDER, exist_ok=True)
        
        # 保存文件
        with open(filepath, 'wb') as f:
            f.write(audio_bytes)
        
        # 返回相对路径
        return f"audio/{filename}"
        
    except Exception as e:
        print(f"保存音频文件错误: {e}")
        return None

def generate_ai_comment(scoring_result, recognition_text):
    """根据评分结果生成AI评语"""
    accuracy = scoring_result['accuracy']
    fluency = scoring_result['fluency']
    emotion = scoring_result['emotion']
    rhythm = scoring_result['rhythm']
    total = scoring_result['total']
    
    # 根据总分确定整体评价
    if total >= 90:
        overall_comment = "🌟 太棒了！你的表现非常出色！"
    elif total >= 80:
        overall_comment = "👍 很好！你的表现很不错！"
    elif total >= 70:
        overall_comment = "💪 不错！继续加油！"
    elif total >= 60:
        overall_comment = "📈 有进步！再接再厉！"
    else:
        overall_comment = "🎯 加油！相信你会越来越好！"
    
    # 分析各项能力
    strengths = []
    improvements = []
    
    if accuracy >= 85:
        strengths.append("发音准确度很高")
    elif accuracy < 70:
        improvements.append("发音准确度")
        
    if fluency >= 85:
        strengths.append("语速流畅自然")
    elif fluency < 70:
        improvements.append("语速流畅度")
        
    if emotion >= 85:
        strengths.append("情感表达丰富")
    elif emotion < 70:
        improvements.append("情感表达")
        
    if rhythm >= 85:
        strengths.append("节奏韵律优美")
    elif rhythm < 70:
        improvements.append("节奏韵律")
    
    # 构建评语
    comment_parts = [overall_comment]
    
    if strengths:
        comment_parts.append(f"特别值得表扬的是：{', '.join(strengths)}。")
    
    if improvements:
        comment_parts.append(f"建议在{', '.join(improvements)}方面多加练习。")
    
    # 添加鼓励性结尾
    encouragement = [
        "继续保持这样的学习热情！",
        "每一次练习都是进步！",
        "你的努力一定会带来收获！",
        "坚持就是胜利！",
        "相信你会越来越棒！"
    ]
    
    import random
    comment_parts.append(random.choice(encouragement))
    
    return " ".join(comment_parts)

# 静态文件路由
@app.route('/')
def index():
    return send_from_directory('static', 'index.html')

@app.route('/teacher')
def teacher():
    return send_from_directory('static', 'teacher.html')

@app.route('/static/<path:filename>')
def static_files(filename):
    return send_from_directory('static', filename)

# API路由
@app.route('/api/auth/register', methods=['POST'])
def register():
    data = request.get_json()
    
    # 检查用户是否已存在
    if User.query.filter_by(username=data['username']).first():
        return jsonify({'error': '用户名已存在'}), 400
    
    if User.query.filter_by(email=data['email']).first():
        return jsonify({'error': '邮箱已存在'}), 400
    
    # 创建新用户
    user = User(
        username=data['username'],
        email=data['email'],
        password_hash=generate_password_hash(data['password']),
        role=data['role']
    )
    
    db.session.add(user)
    db.session.commit()
    
    return jsonify({'message': '注册成功'}), 201

@app.route('/api/auth/login', methods=['POST'])
def login():
    data = request.get_json()
    print(f"登录请求数据: {data}")  # 调试信息
    
    user = User.query.filter_by(username=data['username']).first()
    print(f"找到用户: {user}")  # 调试信息
    
    if user and check_password_hash(user.password_hash, data['password']):
        # 验证角色是否匹配（如果前端提供了角色）
        if 'role' in data and data['role'] != user.role:
            print(f"角色不匹配: 请求角色={data['role']}, 用户角色={user.role}")
            return jsonify({'error': '角色不匹配'}), 401
        
        access_token = create_access_token(identity=str(user.id))
        print(f"登录成功: {user.username}")
        return jsonify({
            'access_token': access_token,
            'user': {
                'id': user.id,
                'username': user.username,
                'role': user.role
            }
        })
    
    print(f"登录失败: 用户名={data['username']}")
    return jsonify({'error': '用户名或密码错误'}), 401

@app.route('/api/courses', methods=['GET'])
@jwt_required()
def get_courses():
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    if user.role == 'teacher':
        # 教师：返回自己创建的所有活跃课程
        courses = Course.query.filter_by(teacher_id=user_id, is_active=True).all()
    else:
        # 学生：只返回分配给自己的课程（通过课程安排）
        assignments = CourseAssignment.query.filter_by(student_id=user_id).all()
        course_ids = [assignment.course_id for assignment in assignments]
        courses = Course.query.filter(Course.id.in_(course_ids), Course.is_active == True).all() if course_ids else []
    
    return jsonify([{
        'id': course.id,
        'title': course.title,
        'content': course.content,
        'main_text': course.main_text,
        'explanation': course.explanation,
        'audio_url': course.audio_url,
        'created_at': course.created_at.isoformat()
    } for course in courses])

@app.route('/api/courses', methods=['POST'])
@jwt_required()
def create_course():
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    if user.role != 'teacher':
        return jsonify({'error': '只有教师可以创建课程'}), 403
    
    data = request.get_json()
    course = Course(
        title=data['title'],
        content=data['content'],
        audio_url=data.get('audio_url'),
        teacher_id=user_id
    )
    
    db.session.add(course)
    db.session.commit()
    
    return jsonify({'message': '课程创建成功', 'course_id': course.id}), 201

@app.route('/api/checkins', methods=['POST'])
@jwt_required()
def create_checkin():
    user_id = get_jwt_identity()
    data = request.get_json()
    
    # 获取课程信息
    course_id = data.get('course_id')
    course = Course.query.get(course_id)
    if not course:
        return jsonify({'error': '课程不存在'}), 404
    
    # 检查是否为练习模式
    is_practice = data.get('is_practice', False)
    
    # 只有非练习模式才检查重复打卡
    if not is_practice:
        # 检查是否已有该课程今日的打卡记录
        today = datetime.now().date()
        existing_checkin = Checkin.query.filter(
            Checkin.user_id == user_id,
            Checkin.course_id == course_id,
            db.func.date(Checkin.created_at) == today
        ).first()
        
        if existing_checkin:
            return jsonify({'error': '今日已打卡，请勿重复打卡'}), 400
    
    # 获取评分数据
    score = data.get('score', 0)
    recognition_text = data.get('recognition_text', '')
    audio_data = data.get('audio_data', '')
    
    # 保存音频文件
    audio_file_path = None
    if audio_data:
        audio_file_path = save_audio_file(audio_data, user_id, course_id)
        if not audio_file_path:
            print("警告: 音频文件保存失败，将使用Base64存储")
            audio_file_path = audio_data[:100] + "..."  # 只存储前100个字符作为标识
    
    # 模拟AI评分结果（实际应用中这里会调用真实的AI评分服务）
    scoring_result = {
        'accuracy': data.get('accuracy_score', 80),
        'fluency': data.get('fluency_score', 75),
        'emotion': data.get('emotion_score', 70),
        'rhythm': data.get('rhythm_score', 75),
        'total': score
    }
    
    # 生成AI评语
    ai_comment = generate_ai_comment(scoring_result, recognition_text)
    
    try:
        if is_practice:
            # 练习模式：不创建打卡记录，只返回评分结果
            return jsonify({
                'message': '练习完成',
                'is_practice': True,
                'score': scoring_result['total'],
                'scores': {
                    'accuracy': scoring_result['accuracy'],
                    'fluency': scoring_result['fluency'],
                    'emotion': scoring_result['emotion'],
                    'rhythm': scoring_result['rhythm']
                },
                'ai_comment': ai_comment
            }), 200
        else:
            # 正式打卡：创建打卡记录
        checkin = Checkin(
            user_id=user_id,
            course_id=course_id,
            audio_file=audio_file_path,
            score=scoring_result['total'],
            feedback=f"发音准确度: {scoring_result['accuracy']}, 语速流畅度: {scoring_result['fluency']}, 情感表达: {scoring_result['emotion']}, 节奏韵律: {scoring_result['rhythm']}",
            pronunciation_score=scoring_result['accuracy'],
            fluency_score=scoring_result['fluency'],
            completeness_score=scoring_result['emotion'],
            accuracy_score=scoring_result['accuracy'],
            emotion_score=scoring_result['emotion'],
            rhythm_score=scoring_result['rhythm'],
            recognition_text=recognition_text,
                recognition_confidence=data.get('recognition_confidence', 0.95),
                ai_comment=ai_comment
        )
        
        db.session.add(checkin)
        db.session.commit()
        
        return jsonify({
            'message': '打卡成功',
            'checkin_id': checkin.id,
            'score': scoring_result['total'],
            'scores': {
                'accuracy': scoring_result['accuracy'],
                'fluency': scoring_result['fluency'],
                'emotion': scoring_result['emotion'],
                'rhythm': scoring_result['rhythm']
            },
                'ai_comment': ai_comment,
            'audio_file': audio_file_path
        }), 201
        
    except Exception as e:
        print(f"打卡错误: {e}")
        return jsonify({'error': '打卡失败'}), 500

@app.route('/api/checkins', methods=['GET'])
@jwt_required()
def get_checkins():
    user_id = get_jwt_identity()
    checkins = Checkin.query.filter_by(user_id=user_id).order_by(Checkin.created_at.desc()).all()
    
    return jsonify([{
        'id': checkin.id,
        'course_id': checkin.course_id,
        'course_title': checkin.course.title,
        'score': checkin.score,
        'feedback': checkin.feedback,
        'scores': {
            'accuracy': checkin.accuracy_score,
            'fluency': checkin.fluency_score,
            'emotion': checkin.emotion_score,
            'rhythm': checkin.rhythm_score
        },
        'recognition_text': checkin.recognition_text,
        'recognition_confidence': checkin.recognition_confidence,
        'created_at': checkin.created_at.isoformat()
    } for checkin in checkins])

@app.route('/api/checkin/history', methods=['GET'])
@jwt_required()
def get_checkin_history():
    user_id = get_jwt_identity()
    checkins = Checkin.query.filter_by(user_id=user_id).order_by(Checkin.created_at.desc()).all()
    
    return jsonify([{
        'id': checkin.id,
        'course_title': checkin.course.title,
        'score': checkin.score,
        'feedback': checkin.feedback,
        'created_at': checkin.created_at.isoformat()
    } for checkin in checkins])

@app.route('/api/checkins/<int:checkin_id>', methods=['GET'])
@jwt_required()
def get_checkin_detail(checkin_id):
    """获取单个打卡记录的完整详情"""
    user_id = get_jwt_identity()
    checkin = Checkin.query.get_or_404(checkin_id)
    
    # 验证权限：只能查看自己的打卡记录
    if checkin.user_id != user_id:
        user = User.query.get(user_id)
        # 教师可以查看学生的打卡记录
        if user.role != 'teacher':
            return jsonify({'error': '无权查看此打卡记录'}), 403
    
    return jsonify({
        'id': checkin.id,
        'course_id': checkin.course_id,
        'course_title': checkin.course.title,
        'score': checkin.score,
        'scores': {
            'accuracy': checkin.accuracy_score,
            'fluency': checkin.fluency_score,
            'emotion': checkin.emotion_score,
            'rhythm': checkin.rhythm_score
        },
        'feedback': checkin.feedback,
        'ai_comment': checkin.ai_comment,
        'recognition_text': checkin.recognition_text,
        'recognition_confidence': checkin.recognition_confidence,
        'audio_file': checkin.audio_file,
        'created_at': checkin.created_at.isoformat()
    })

@app.route('/api/audio/<filename>', methods=['GET'])
@jwt_required()
def get_audio_file(filename):
    """获取音频文件（支持 Cloudinary 和本地存储）"""
    import os
    from flask import redirect
    user_id = get_jwt_identity()
    
    # 查找包含此音频文件的打卡记录
    # 尝试直接匹配 filename，也尝试匹配 audio/filename 格式
    checkin = Checkin.query.filter_by(audio_file=filename).first()
    if not checkin:
        checkin = Checkin.query.filter_by(audio_file=f"audio/{filename}").first()
    
    if not checkin:
        return jsonify({'error': '音频文件不存在'}), 404
    
    # 验证权限：只能访问自己的音频或教师可以访问
    if checkin.user_id != user_id:
        user = User.query.get(user_id)
        if user.role != 'teacher':
            return jsonify({'error': '无权访问此音频文件'}), 403
    
    # 检查文件是否存储在 Cloudinary
    audio_file_path = checkin.audio_file
    if is_cloudinary_configured() and audio_file_path.startswith('audio/'):
        try:
            # 提取 public_id（去掉 audio/ 前缀）
            public_id = audio_file_path.replace('audio/', '', 1)
            # 移除文件扩展名（Cloudinary 的 public_id 不包含扩展名）
            if '.' in public_id:
                public_id = public_id.rsplit('.', 1)[0]
            
            # 获取 Cloudinary URL
            url = get_cloudinary_url(public_id, folder='audio', resource_type='raw')
            if url:
                # 重定向到 Cloudinary URL
                return redirect(url, code=302)
        except Exception as e:
            print(f"获取 Cloudinary URL 错误: {e}，回退到本地存储")
    
    # 回退到本地存储
    # 处理 audio/filename 格式
    if audio_file_path.startswith('audio/'):
        local_filename = audio_file_path.replace('audio/', '')
    else:
        local_filename = audio_file_path
    
    uploads_dir = os.path.join(os.path.dirname(__file__), 'uploads')
    local_file_path = os.path.join(uploads_dir, local_filename)
    
    if os.path.exists(local_file_path):
        return send_from_directory(uploads_dir, local_filename)
    else:
        return jsonify({'error': '音频文件不存在'}), 404

@app.route('/api/user/stats', methods=['GET'])
@jwt_required()
def get_user_stats():
    user_id = get_jwt_identity()
    checkins = Checkin.query.filter_by(user_id=user_id).all()
    
    # 计算统计数据
    total_checkins = len(checkins)
    average_score = sum(c.score for c in checkins) / total_checkins if total_checkins > 0 else 0
    
    # 计算连续打卡天数
    consecutive_days = 0
    if checkins:
        # 获取唯一的打卡日期并排序
        unique_dates = sorted(list(set([c.created_at.date() for c in checkins])), reverse=True)
        today = datetime.now().date()
        
        # 只有今天或昨天有打卡才开始计算连续天数
        if unique_dates[0] == today or unique_dates[0] == today - timedelta(days=1):
            consecutive_days = 1
            for i in range(1, len(unique_dates)):
                if unique_dates[i] == unique_dates[i-1] - timedelta(days=1):
                    consecutive_days += 1
                else:
                    break
    
    # 计算成就数量（简单示例）
    achievement_count = 0
    if total_checkins >= 7:
        achievement_count += 1  # 连续一周
    if total_checkins >= 30:
        achievement_count += 1  # 连续一月
    if average_score >= 90:
        achievement_count += 1  # 高分成就
    
    # 计算本周和本月进度
    today = datetime.now()
    week_start = today - timedelta(days=today.weekday())
    month_start = today.replace(day=1)
    
    week_checkins = len([c for c in checkins if c.created_at >= week_start])
    month_checkins = len([c for c in checkins if c.created_at >= month_start])
    
    return jsonify({
        'total_checkins': total_checkins,
        'consecutive_days': consecutive_days,
        'average_score': round(average_score, 1),
        'achievement_count': achievement_count,
        'week_checkins': week_checkins,  # 前端需要的字段
        'month_checkins': month_checkins,  # 前端需要的字段
        'week_progress': f"{week_checkins}/7",  # 保留兼容性
        'month_progress': f"{month_checkins}/30",  # 保留兼容性
        'week_progress_percent': round((week_checkins / 7) * 100, 1),
        'month_progress_percent': round((month_checkins / 30) * 100, 1)
    })

@app.route('/api/achievements', methods=['GET'])
@jwt_required()
def get_achievements():
    """获取用户成就列表"""
    user_id = get_jwt_identity()
    
    # 从数据库获取已解锁的成就
    unlocked_achievements = Achievement.query.filter_by(user_id=user_id).all()
    unlocked_keys = {a.achievement_key for a in unlocked_achievements}
    
    # 成就配置（与前端保持一致）
    achievement_config = {
        'first_checkin': {
            'name': '初出茅庐',
            'description': '完成第一次打卡',
            'icon': 'fas fa-seedling',
            'color': '#10b981'
        },
        'week_streak': {
            'name': '坚持不懈',
            'description': '连续打卡7天',
            'icon': 'fas fa-fire',
            'color': '#ef4444'
        },
        'month_streak': {
            'name': '持之以恒',
            'description': '连续打卡30天',
            'icon': 'fas fa-calendar-alt',
            'color': '#8b5cf6'
        },
        'score_80': {
            'name': '学有所成',
            'description': '连续5次打卡平均分达到80分',
            'icon': 'fas fa-star',
            'color': '#f59e0b'
        },
        'score_90': {
            'name': '精益求精',
            'description': '连续5次打卡平均分达到90分',
            'icon': 'fas fa-crown',
            'color': '#ffd700'
        },
        'all_courses': {
            'name': '博学多才',
            'description': '完成所有课程',
            'icon': 'fas fa-graduation-cap',
            'color': '#06b6d4'
        }
    }
    
    # 构建成就列表
    achievements = []
    for key, config in achievement_config.items():
        achievement = {
            'key': key,
            'name': config['name'],
            'description': config['description'],
            'icon': config['icon'],
            'color': config['color'],
            'unlocked': key in unlocked_keys,
            'unlocked_at': None
        }
        
        # 如果已解锁，添加解锁时间
        if key in unlocked_keys:
            achievement_obj = next(a for a in unlocked_achievements if a.achievement_key == key)
            achievement['unlocked_at'] = achievement_obj.unlocked_at.isoformat()
        
        achievements.append(achievement)
    
    return jsonify(achievements)

@app.route('/api/achievements', methods=['POST'])
@jwt_required()
def unlock_achievement():
    """解锁成就"""
    user_id = get_jwt_identity()
    data = request.get_json()
    achievement_key = data.get('achievement_key')
    
    if not achievement_key:
        return jsonify({'error': '成就标识符不能为空'}), 400
    
    # 检查是否已经解锁
    existing = Achievement.query.filter_by(
        user_id=user_id, 
        achievement_key=achievement_key
    ).first()
    
    if existing:
        return jsonify({'message': '成就已解锁', 'achievement': {
            'key': achievement_key,
            'unlocked_at': existing.unlocked_at.isoformat()
        }})
    
    # 创建新成就记录
    achievement = Achievement(
        user_id=user_id,
        achievement_key=achievement_key
    )
    
    db.session.add(achievement)
    db.session.commit()
    
    return jsonify({
        'message': '成就解锁成功',
        'achievement': {
            'key': achievement_key,
            'unlocked_at': achievement.unlocked_at.isoformat()
        }
    }), 201

@app.route('/api/speech/recognize', methods=['POST'])
@jwt_required()
def recognize_speech():
    """语音识别API端点"""
    try:
        data = request.get_json()
        audio_data = data.get('audio_data')
        audio_format = data.get('audio_format', 'wav')
        sample_rate = data.get('sample_rate', 16000)
        
        if not audio_data:
            return jsonify({'error': '缺少音频数据'}), 400
        
        # 解码base64音频数据
        import base64
        try:
            audio_bytes = base64.b64decode(audio_data)
        except Exception as e:
            return jsonify({'error': '音频数据格式错误'}), 400
        
        # 调用腾讯云语音识别
        result = recognize_audio_for_checkin(audio_bytes)
        
        if result['success']:
            return jsonify({
                'text': result['text'],
                'confidence': result['confidence'],
                'duration': result['duration']
            })
        else:
            return jsonify({'error': result['error']}), 500
            
    except Exception as e:
        print(f"语音识别错误: {e}")
        return jsonify({'error': '语音识别服务暂时不可用'}), 500

@app.route('/api/ai/scoring', methods=['POST'])
@jwt_required()
def ai_scoring():
    """AI评分API端点"""
    try:
        data = request.get_json()
        recognition_text = data.get('recognition_text', '')
        confidence = data.get('confidence', 0.0)
        duration = data.get('duration', 0.0)
        target_text = data.get('target_text', '')
        
        # 调用AI评分服务
        scoring_result = scoring_service.score_recitation(
            recognition_text=recognition_text,
            target_text=target_text,
            confidence=confidence,
            duration=duration
        )
        
        return jsonify({
            'accuracy_score': scoring_result['accuracy_score'],
            'fluency_score': scoring_result['fluency_score'],
            'emotion_score': scoring_result['emotion_score'],
            'rhythm_score': scoring_result['rhythm_score'],
            'total_score': scoring_result['total_score'],
            'feedback': scoring_result['feedback']
        })
        
    except Exception as e:
        print(f"AI评分错误: {e}")
        # 返回默认评分
        return jsonify({
            'accuracy_score': 80,
            'fluency_score': 75,
            'emotion_score': 70,
            'rhythm_score': 75,
            'total_score': 75,
            'feedback': 'AI评分服务暂时不可用，已使用默认评分'
        })

@app.route('/api/ai/detailed-feedback', methods=['POST'])
@jwt_required()
def get_detailed_feedback():
    """获取详细的AI评分反馈（面向学生和家长）"""
    try:
        data = request.get_json()
        accuracy = data.get('accuracy_score', 0)
        fluency = data.get('fluency_score', 0)
        emotion = data.get('emotion_score', 0)
        rhythm = data.get('rhythm_score', 0)
        
        # 调用AI评分服务生成详细反馈
        detailed_feedback = scoring_service.generate_detailed_feedback(
            accuracy=accuracy,
            fluency=fluency,
            emotion=emotion,
            rhythm=rhythm
        )
        
        return jsonify(detailed_feedback)
        
    except Exception as e:
        print(f"生成详细反馈错误: {e}")
        return jsonify({
            'error': '生成详细反馈失败',
            'overall_comment': '评分服务暂时不可用',
            'overall_level': '待评估'
        }), 500

@app.route('/api/analytics/growth', methods=['GET'])
@jwt_required()
def get_growth_analytics():
    user_id = get_jwt_identity()
    checkins = Checkin.query.filter_by(user_id=user_id).order_by(Checkin.created_at).all()
    
    # 计算成长曲线数据
    dates = []
    scores = []
    for checkin in checkins:
        dates.append(checkin.created_at.strftime('%Y-%m-%d'))
        scores.append(checkin.score)
    
    # 计算连续打卡天数
    consecutive_days = 0
    current_date = datetime.now().date()
    for i in range(len(checkins)):
        checkin_date = checkins[-(i+1)].created_at.date()
        if checkin_date == current_date - timedelta(days=i):
            consecutive_days += 1
        else:
            break
    
    return jsonify({
        'dates': dates,
        'scores': scores,
        'consecutive_days': consecutive_days,
        'total_checkins': len(checkins),
        'average_score': sum(scores) / len(scores) if scores else 0
    })

@app.route('/api/courses/<int:course_id>', methods=['PUT'])
@jwt_required()
def update_course(course_id):
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    if user.role != 'teacher':
        return jsonify({'error': '只有教师可以编辑课程'}), 403
    
    course = Course.query.get(course_id)
    if not course or course.teacher_id != user_id:
        return jsonify({'error': '课程不存在或无权限'}), 404
    
    data = request.get_json()
    course.title = data['title']
    course.content = data['content']
    course.audio_url = data.get('audio_url')
    
    db.session.commit()
    return jsonify({'message': '课程更新成功'})

@app.route('/api/courses/<int:course_id>', methods=['DELETE'])
@jwt_required()
def delete_course(course_id):
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    if user.role != 'teacher':
        return jsonify({'error': '只有教师可以删除课程'}), 403
    
    course = Course.query.get(course_id)
    if not course or course.teacher_id != user_id:
        return jsonify({'error': '课程不存在或无权限'}), 404
    
    # 删除相关打卡记录
    Checkin.query.filter_by(course_id=course_id).delete()
    
    # 删除课程
    db.session.delete(course)
    db.session.commit()
    return jsonify({'message': '课程删除成功'})

# ============ 管理员API（学生管理） ============

@app.route('/api/admin/students', methods=['GET'])
@jwt_required()
def get_all_students():
    """获取所有学生列表（教师用）"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    if user.role != 'teacher':
        return jsonify({'error': '只有教师可以查看学生列表'}), 403
    
    # 获取所有学生
    students = User.query.filter_by(role='student').order_by(User.created_at.desc()).all()
    
    result = []
    for student in students:
        # 获取该学生的统计数据
        checkins = Checkin.query.filter_by(user_id=student.id).all()
        total_checkins = len(checkins)
        avg_score = sum(c.score for c in checkins) / total_checkins if total_checkins > 0 else 0
        
        # 计算连续打卡天数（简化版：最近30天内的打卡天数）
        from datetime import datetime, timedelta
        thirty_days_ago = datetime.utcnow() - timedelta(days=30)
        recent_checkins = [c for c in checkins if c.created_at >= thirty_days_ago]
        unique_days = len(set(c.created_at.date() for c in recent_checkins))
        
        result.append({
            'id': student.id,
            'username': student.username,
            'email': student.email,
            'created_at': student.created_at.isoformat() if student.created_at else None,
            'total_checkins': total_checkins,
            'avg_score': round(avg_score, 1),
            'consecutive_days': unique_days,
            'status': 'active' if total_checkins > 0 else 'inactive'
        })
    
    return jsonify(result)

@app.route('/api/admin/students', methods=['POST'])
@jwt_required()
def create_student():
    """创建新学生账号（教师用）"""
    try:
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
        if not user:
            return jsonify({'error': '用户不存在'}), 404
        
    if user.role != 'teacher':
        return jsonify({'error': '只有教师可以创建学生账号'}), 403
    
    data = request.get_json()
    
        if not data:
            return jsonify({'error': '请求数据为空'}), 400
        
    # 验证必填字段
    if not data.get('username'):
        return jsonify({'error': '用户名不能为空'}), 400
    
    if not data.get('password'):
        return jsonify({'error': '密码不能为空'}), 400
    
    if len(data['password']) < 6:
        return jsonify({'error': '密码至少需要6位字符'}), 400
    
    # 检查用户名是否已存在
    if User.query.filter_by(username=data['username']).first():
        return jsonify({'error': '用户名已存在'}), 400
    
    # 检查邮箱是否已存在（如果提供了邮箱）
    if data.get('email') and User.query.filter_by(email=data['email']).first():
        return jsonify({'error': '邮箱已被使用'}), 400
    
    # 创建新学生
    new_student = User(
        username=data['username'],
        email=data.get('email'),
        password_hash=generate_password_hash(data['password']),
        role='student'
    )
    
    db.session.add(new_student)
    db.session.commit()
    
    return jsonify({
        'message': '学生创建成功',
        'student': {
            'id': new_student.id,
            'username': new_student.username,
            'email': new_student.email
        }
    }), 201
        
    except Exception as e:
        db.session.rollback()
        print(f'创建学生错误: {str(e)}')
        import traceback
        traceback.print_exc()
        return jsonify({'error': f'创建学生失败: {str(e)}'}), 500

@app.route('/api/admin/students/<int:student_id>', methods=['DELETE'])
@jwt_required()
def delete_student(student_id):
    """删除学生账号（教师用）"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    if user.role != 'teacher':
        return jsonify({'error': '只有教师可以删除学生账号'}), 403
    
    student = User.query.get(student_id)
    if not student or student.role != 'student':
        return jsonify({'error': '学生不存在'}), 404
    
    # 删除学生的打卡记录
    Checkin.query.filter_by(user_id=student_id).delete()
    
    # 删除学生的课程安排
    CourseAssignment.query.filter_by(student_id=student_id).delete()
    
    # 删除学生的成就记录
    Achievement.query.filter_by(user_id=student_id).delete()
    
    # 删除学生账号
    db.session.delete(student)
    db.session.commit()
    
    return jsonify({'message': '学生删除成功'})

# ============ 课程安排/作业管理API ============

@app.route('/api/assignments', methods=['POST'])
@jwt_required()
def create_assignment():
    """创建课程任务（教师给学生布置作业）"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    if user.role != 'teacher':
        return jsonify({'error': '只有教师可以布置课程任务'}), 403
    
    data = request.get_json()
    
    # 验证必填字段
    if not data.get('course_id') or not data.get('student_id'):
        return jsonify({'error': '课程ID和学生ID为必填项'}), 400
    
    # 验证课程存在且属于该教师
    course_id = data['course_id']
    
    # 直接查询数据库
    course = Course.query.get(course_id)
    
    if not course:
        return jsonify({'error': f'课程不存在，ID: {course_id}'}), 404
    
    if course.teacher_id != int(user_id):
        return jsonify({'error': f'权限不足，课程教师ID: {course.teacher_id}, 当前用户ID: {user_id}'}), 404
    
    # 验证学生存在
    student = User.query.get(data['student_id'])
    if not student or student.role != 'student':
        return jsonify({'error': '学生不存在'}), 404
    
    # 解析时间
    start_time = None
    due_time = None
    if data.get('start_time'):
        try:
            start_time = datetime.fromisoformat(data['start_time'].replace('Z', '+00:00'))
        except:
            start_time = datetime.strptime(data['start_time'], '%Y-%m-%d %H:%M:%S')
    
    if data.get('due_time'):
        try:
            due_time = datetime.fromisoformat(data['due_time'].replace('Z', '+00:00'))
        except:
            due_time = datetime.strptime(data['due_time'], '%Y-%m-%d %H:%M:%S')
    
    # 创建任务
    assignment = CourseAssignment(
        course_id=data['course_id'],
        student_id=data['student_id'],
        teacher_id=user_id,
        title=data.get('title', course.title),
        description=data.get('description', ''),
        start_time=start_time,
        due_time=due_time,
        status='pending'
    )
    
    db.session.add(assignment)
    db.session.commit()
    
    return jsonify({
        'message': '课程任务创建成功',
        'assignment_id': assignment.id,
        'assignment': {
            'id': assignment.id,
            'course_id': assignment.course_id,
            'course_title': course.title,
            'student_id': assignment.student_id,
            'student_name': student.username,
            'title': assignment.title,
            'description': assignment.description,
            'start_time': assignment.start_time.isoformat() if assignment.start_time else None,
            'due_time': assignment.due_time.isoformat() if assignment.due_time else None,
            'status': assignment.status,
            'assigned_at': assignment.assigned_at.isoformat()
        }
    }), 201

@app.route('/api/assignments', methods=['GET'])
@jwt_required()
def get_assignments():
    """获取课程任务列表（教师查看所有，学生查看自己的）"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    if user.role == 'teacher':
        # 教师查看自己创建的所有任务
        assignments = CourseAssignment.query.filter_by(teacher_id=user_id).order_by(CourseAssignment.assigned_at.desc()).all()
    elif user.role == 'student':
        # 学生只能查看分配给自己的任务
        assignments = CourseAssignment.query.filter_by(student_id=user_id).order_by(CourseAssignment.assigned_at.desc()).all()
    else:
        return jsonify({'error': '权限不足'}), 403
    
    # 更新逾期状态和已完成状态
    now = datetime.utcnow()
    for assignment in assignments:
        if assignment.status == 'pending' and assignment.due_time and assignment.due_time < now:
            assignment.status = 'overdue'
        # 如果任务有checkin_id但状态还是pending或overdue，自动更新为completed
        if assignment.checkin_id and (assignment.status == 'pending' or assignment.status == 'overdue'):
            assignment.status = 'completed'
            if not assignment.completed_at:
                assignment.completed_at = datetime.utcnow()
    db.session.commit()
    
    result = []
    for assignment in assignments:
        course = Course.query.get(assignment.course_id)
        student = User.query.get(assignment.student_id)
        
        result.append({
            'id': assignment.id,
            'course_id': assignment.course_id,
            'course_title': course.title if course else '未知课程',
            'course_content': course.content if course else '',
            'student_id': assignment.student_id,
            'student_name': student.username if student else '未知学生',
            'title': assignment.title,
            'description': assignment.description,
            'start_time': assignment.start_time.isoformat() if assignment.start_time else None,
            'due_time': assignment.due_time.isoformat() if assignment.due_time else None,
            'status': assignment.status,
            'assigned_at': assignment.assigned_at.isoformat(),
            'completed_at': assignment.completed_at.isoformat() if assignment.completed_at else None,
            'checkin_id': assignment.checkin_id
        })
    
    return jsonify(result)

@app.route('/api/assignments/<int:assignment_id>', methods=['GET'])
@jwt_required()
def get_assignment_detail(assignment_id):
    """获取任务详情"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    assignment = CourseAssignment.query.get(assignment_id)
    if not assignment:
        return jsonify({'error': '任务不存在'}), 404
    
    # 权限检查：教师只能看自己创建的，学生只能看分配给自己的
    if user.role == 'teacher' and assignment.teacher_id != user_id:
        return jsonify({'error': '无权限查看此任务'}), 403
    if user.role == 'student' and assignment.student_id != user_id:
        return jsonify({'error': '无权限查看此任务'}), 403
    
    course = Course.query.get(assignment.course_id)
    student = User.query.get(assignment.student_id)
    
    result = {
        'id': assignment.id,
        'course_id': assignment.course_id,
        'course_title': course.title if course else '未知课程',
        'course_content': course.content if course else '',
        'course_main_text': course.main_text if course else '',
        'student_id': assignment.student_id,
        'student_name': student.username if student else '未知学生',
        'title': assignment.title,
        'description': assignment.description,
        'start_time': assignment.start_time.isoformat() if assignment.start_time else None,
        'due_time': assignment.due_time.isoformat() if assignment.due_time else None,
        'status': assignment.status,
        'assigned_at': assignment.assigned_at.isoformat(),
        'completed_at': assignment.completed_at.isoformat() if assignment.completed_at else None,
        'checkin_id': assignment.checkin_id
    }
    
    # 如果有关联的打卡记录，返回打卡信息
    if assignment.checkin_id:
        checkin = Checkin.query.get(assignment.checkin_id)
        if checkin:
            result['checkin'] = {
                'id': checkin.id,
                'score': checkin.score,
                'feedback': checkin.feedback,
                'created_at': checkin.created_at.isoformat()
            }
    
    return jsonify(result)

@app.route('/api/assignments/<int:assignment_id>', methods=['PUT'])
@jwt_required()
def update_assignment(assignment_id):
    """更新课程任务"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    assignment = CourseAssignment.query.get(assignment_id)
    if not assignment:
        return jsonify({'error': '任务不存在'}), 404
    
    # 只有创建该任务的教师可以更新
    if user.role != 'teacher' or assignment.teacher_id != user_id:
        return jsonify({'error': '无权限修改此任务'}), 403
    
    data = request.get_json()
    
    # 更新字段
    if 'title' in data:
        assignment.title = data['title']
    if 'description' in data:
        assignment.description = data['description']
    if 'start_time' in data:
        try:
            assignment.start_time = datetime.fromisoformat(data['start_time'].replace('Z', '+00:00'))
        except:
            assignment.start_time = datetime.strptime(data['start_time'], '%Y-%m-%d %H:%M:%S')
    if 'due_time' in data:
        try:
            assignment.due_time = datetime.fromisoformat(data['due_time'].replace('Z', '+00:00'))
        except:
            assignment.due_time = datetime.strptime(data['due_time'], '%Y-%m-%d %H:%M:%S')
    if 'status' in data:
        assignment.status = data['status']
    
    db.session.commit()
    
    return jsonify({'message': '任务更新成功'})

@app.route('/api/assignments/<int:assignment_id>', methods=['DELETE'])
@jwt_required()
def delete_assignment(assignment_id):
    """删除课程任务"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    assignment = CourseAssignment.query.get(assignment_id)
    if not assignment:
        return jsonify({'error': '任务不存在'}), 404
    
    # 只有创建该任务的教师可以删除
    if user.role != 'teacher' or assignment.teacher_id != user_id:
        return jsonify({'error': '无权限删除此任务'}), 403
    
    db.session.delete(assignment)
    db.session.commit()
    
    return jsonify({'message': '任务删除成功'})

@app.route('/api/assignments/<int:assignment_id>/complete', methods=['POST'])
@jwt_required()
def complete_assignment(assignment_id):
    """学生完成任务（提交打卡后自动调用）"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    assignment = CourseAssignment.query.get(assignment_id)
    if not assignment:
        return jsonify({'error': '任务不存在'}), 404
    
    # 只有分配给该学生的任务才能由该学生完成
    if user.role != 'student' or assignment.student_id != int(user_id):
        return jsonify({'error': '无权限完成此任务'}), 403
    
    # 检查是否为补打卡
    now = datetime.utcnow()
    is_makeup = False
    if assignment.due_time and assignment.due_time < now:
        # 计算逾期天数
        overdue_days = (now - assignment.due_time).days
        if overdue_days > 3:
            return jsonify({'error': '任务已逾期超过3天，无法补打卡'}), 400
        elif overdue_days > 0:
            is_makeup = True
    
    data = request.get_json() or {}
    checkin_id = data.get('checkin_id')
    
    assignment.status = 'completed'
    assignment.completed_at = datetime.utcnow()
    if checkin_id:
        assignment.checkin_id = checkin_id
    
    # 如果是补打卡，添加特殊标记
    if is_makeup:
        assignment.is_makeup = True
    
    db.session.commit()
    
    message = '任务已完成'
    if is_makeup:
        message = '任务补打卡完成'
    
    return jsonify({'message': message, 'is_makeup': is_makeup})

@app.route('/api/assignments/batch', methods=['POST'])
@jwt_required()
def create_batch_assignments():
    """批量创建课程任务（教师批量给学生布置作业）"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    if user.role != 'teacher':
        return jsonify({'error': '只有教师可以批量布置课程任务'}), 403
    
    data = request.get_json()
    
    # 验证必填字段
    if not data.get('student_ids') or not data.get('courses'):
        return jsonify({'error': '学生ID列表和课程列表为必填项'}), 400
    
    student_ids = data['student_ids']
    courses = data['courses']
    
    if not isinstance(student_ids, list) or not isinstance(courses, list):
        return jsonify({'error': '学生ID和课程数据格式错误'}), 400
    
    if len(student_ids) == 0 or len(courses) == 0:
        return jsonify({'error': '至少需要选择一个学生和一门课程'}), 400
    
    # 验证所有学生存在且为学生角色
    students = User.query.filter(
        User.id.in_(student_ids),
        User.role == 'student'
    ).all()
    
    if len(students) != len(student_ids):
        return jsonify({'error': '部分学生不存在或角色不正确'}), 400
    
    # 验证所有课程存在且属于该教师
    course_ids = [course['course_id'] for course in courses]
    teacher_courses = Course.query.filter(
        Course.id.in_(course_ids),
        Course.teacher_id == user_id
    ).all()
    
    print(f"用户ID: {user_id}")
    print(f"课程IDs: {course_ids}")
    print(f"找到的教师课程数量: {len(teacher_courses)}")
    for course in teacher_courses:
        print(f"课程ID: {course.id}, 标题: {course.title}, 教师ID: {course.teacher_id}")
    
    if len(teacher_courses) != len(course_ids):
        return jsonify({'error': '部分课程不存在或不属于当前教师'}), 400
    
    # 检查重复作业
    existing_assignments = CourseAssignment.query.filter(
        CourseAssignment.student_id.in_(student_ids),
        CourseAssignment.course_id.in_(course_ids),
        CourseAssignment.status.in_(['pending', 'in_progress'])
    ).all()
    
    # 构建重复作业映射
    existing_map = {}
    for assignment in existing_assignments:
        key = f"{assignment.student_id}_{assignment.course_id}"
        if key not in existing_map:
            existing_map[key] = []
        existing_map[key].append({
            'student_id': assignment.student_id,
            'student_name': assignment.student.username,
            'course_id': assignment.course_id,
            'course_title': assignment.course.title if assignment.course else f"课程 {assignment.course_id}",
            'assignment_id': assignment.id,
            'due_time': assignment.due_time.isoformat() if assignment.due_time else None
        })
    
    # 如果存在重复且用户选择跳过，则过滤掉重复的
    skip_duplicates = data.get('skip_duplicates', True)
    assignments_to_create = []
    skipped_count = 0
    
    
    for course_data in courses:
        course_id = course_data['course_id']
        due_date = course_data.get('due_date')
        start_time_str = course_data.get('start_time')
        end_time_str = course_data.get('end_time')
        
        if not due_date:
            continue
            
        # 解析时间
        try:
            due_date_obj = datetime.fromisoformat(due_date.replace('Z', '+00:00'))
        except:
            due_date_obj = datetime.strptime(due_date, '%Y-%m-%d')
        
        # 设置开始和结束时间
        start_time = None
        due_time = None
        
        if start_time_str:
            try:
                # 尝试解析完整的时间格式
                start_time = datetime.fromisoformat(start_time_str.replace('Z', '+00:00'))
            except:
                try:
                    # 尝试解析完整的时间格式
                    start_time = datetime.strptime(start_time_str, '%Y-%m-%d %H:%M:%S')
                except:
                    try:
                        # 尝试解析只有时间的格式 (HH:MM)
                        time_parts = start_time_str.split(':')
                        hour = int(time_parts[0])
                        minute = int(time_parts[1]) if len(time_parts) > 1 else 0
                        start_time = due_date_obj.replace(hour=hour, minute=minute, second=0, microsecond=0)
                    except:
                        # 如果都失败了，使用默认时间
                        start_time = due_date_obj.replace(hour=17, minute=0, second=0, microsecond=0)
        else:
            # 默认开始时间为当天17:00
            start_time = due_date_obj.replace(hour=17, minute=0, second=0, microsecond=0)
        
        if end_time_str:
            try:
                # 尝试解析完整的时间格式
                due_time = datetime.fromisoformat(end_time_str.replace('Z', '+00:00'))
            except:
                try:
                    # 尝试解析完整的时间格式
                    due_time = datetime.strptime(end_time_str, '%Y-%m-%d %H:%M:%S')
                except:
                    try:
                        # 尝试解析只有时间的格式 (HH:MM)
                        time_parts = end_time_str.split(':')
                        hour = int(time_parts[0])
                        minute = int(time_parts[1]) if len(time_parts) > 1 else 0
                        due_time = due_date_obj.replace(hour=hour, minute=minute, second=0, microsecond=0)
                    except:
                        # 如果都失败了，使用默认时间
                        due_time = due_date_obj.replace(hour=23, minute=59, second=59, microsecond=0)
        else:
            # 默认结束时间为当天23:59
            due_time = due_date_obj.replace(hour=23, minute=59, second=59, microsecond=0)
        
        # 获取课程信息
        course = next((c for c in teacher_courses if c.id == course_id), None)
        if not course:
            continue
        
        for student_id in student_ids:
            # 检查是否重复
            key = f"{student_id}_{course_id}"
            if key in existing_map and skip_duplicates:
                skipped_count += 1
                continue
            
            # 创建作业对象
            # 确保title字段不为空
            title = None
            if course_data and course_data.get('title'):
                title = course_data.get('title')
            elif course and hasattr(course, 'title') and course.title:
                title = course.title
            else:
                title = f"课程作业 - {course_id}"  # 默认标题
            
            assignment = CourseAssignment(
                course_id=course_id,
                student_id=student_id,
                teacher_id=user_id,
                title=title,
                description=course_data.get('description', '') if course_data else '',
                start_time=start_time,
                due_time=due_time,
                status='pending'
            )
            assignments_to_create.append(assignment)
    
    # 批量创建作业
    try:
        db.session.bulk_save_objects(assignments_to_create)
        db.session.commit()
        
        # 构建结果统计
        created_count = len(assignments_to_create)
        duplicate_list = []
        
        for key, duplicates in existing_map.items():
            duplicate_list.extend(duplicates)
        
        return jsonify({
            'message': '批量课程任务创建完成',
            'statistics': {
                'total_requested': len(student_ids) * len(courses),
                'created_count': created_count,
                'skipped_count': skipped_count,
                'duplicate_count': len(duplicate_list)
            },
            'duplicates': duplicate_list if not skip_duplicates else [],
            'created_assignments': [
                {
                    'course_id': a.course_id,
                    'course_title': next((c.title for c in teacher_courses if c.id == a.course_id), f"课程 {a.course_id}"),
                    'student_id': a.student_id,
                    'student_name': next((s.username for s in students if s.id == a.student_id), f"学生 {a.student_id}"),
                    'due_time': a.due_time.isoformat() if a.due_time else None
                }
                for a in assignments_to_create
            ]
        }), 201
        
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': f'批量创建失败: {str(e)}'}), 500

# ============ 原有API ============

@app.route('/api/teacher/analytics', methods=['GET'])
@jwt_required()
def get_teacher_analytics():
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    if user.role != 'teacher':
        return jsonify({'error': '只有教师可以查看统计数据'}), 403
    
    # 获取教师的所有课程
    courses = Course.query.filter_by(teacher_id=user_id).all()
    course_ids = [course.id for course in courses]
    
    # 获取所有打卡记录
    checkins = Checkin.query.filter(Checkin.course_id.in_(course_ids)).all()
    
    # 统计数据
    total_students = len(set(checkin.user_id for checkin in checkins))
    total_checkins = len(checkins)
    average_score = sum(checkin.score for checkin in checkins) / len(checkins) if checkins else 0
    
    return jsonify({
        'total_students': total_students,
        'total_checkins': total_checkins,
        'average_score': round(average_score, 2),
        'courses': [{
            'id': course.id,
            'title': course.title,
            'checkin_count': len([c for c in checkins if c.course_id == course.id])
        } for course in courses]
    })

@app.route('/api/teacher/checkins', methods=['GET'])
@app.route('/api/admin/checkins', methods=['GET'])
@jwt_required()
def get_teacher_checkins():
    """教师查看所有学生的打卡记录"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    if user.role != 'teacher':
        return jsonify({'error': '只有教师可以查看学生打卡记录'}), 403
    
    # 获取教师的所有课程
    courses = Course.query.filter_by(teacher_id=user_id).all()
    course_ids = [course.id for course in courses]
    
    # 获取查询参数
    course_id = request.args.get('course_id', type=int)
    student_id = request.args.get('student_id', type=int)
    
    # 构建查询
    query = Checkin.query.filter(Checkin.course_id.in_(course_ids))
    
    if course_id:
        query = query.filter_by(course_id=course_id)
    if student_id:
        query = query.filter_by(user_id=student_id)
    
    checkins = query.order_by(Checkin.created_at.desc()).all()
    
    return jsonify([{
        'id': checkin.id,
        'student_id': checkin.user_id,
        'student_name': checkin.user.username,
        'course_id': checkin.course_id,
        'course_title': checkin.course.title,
        'score': checkin.score,
        'scores': {
            'accuracy': checkin.accuracy_score,
            'fluency': checkin.fluency_score,
            'emotion': checkin.emotion_score,
            'rhythm': checkin.rhythm_score
        },
        'feedback': checkin.feedback,
        'recognition_text': checkin.recognition_text,
        'recognition_confidence': checkin.recognition_confidence,
        'audio_file': checkin.audio_file,
        'created_at': checkin.created_at.isoformat()
    } for checkin in checkins])

@app.route('/api/teacher/students', methods=['GET'])
@jwt_required()
def get_teacher_students():
    """获取教师课程的所有学生列表"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    if user.role != 'teacher':
        return jsonify({'error': '只有教师可以查看学生列表'}), 403
    
    # 获取教师的所有课程
    courses = Course.query.filter_by(teacher_id=user_id).all()
    course_ids = [course.id for course in courses]
    
    # 获取所有打卡记录的学生ID
    checkins = Checkin.query.filter(Checkin.course_id.in_(course_ids)).all()
    student_ids = list(set(checkin.user_id for checkin in checkins))
    
    # 获取学生信息
    students = User.query.filter(User.id.in_(student_ids)).all()
    
    return jsonify([{
        'id': student.id,
        'username': student.username,
        'email': student.email,
        'total_checkins': len([c for c in checkins if c.user_id == student.id]),
        'average_score': round(sum(c.score for c in checkins if c.user_id == student.id) / len([c for c in checkins if c.user_id == student.id]), 1) if len([c for c in checkins if c.user_id == student.id]) > 0 else 0,
        'last_checkin': max([c.created_at.isoformat() for c in checkins if c.user_id == student.id], default=None)
    } for student in students])


@app.route('/api/audio/download/<int:checkin_id>', methods=['GET'])
@jwt_required()
def download_audio(checkin_id):
    """
    下载打卡记录的音频文件（支持 Cloudinary 和本地存储）
    """
    from io import BytesIO
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    # 获取打卡记录
    checkin = Checkin.query.get(checkin_id)
    if not checkin:
        return jsonify({'error': '打卡记录不存在'}), 404
    
    # 权限检查
    if user.role == 'teacher':
        # 教师只能下载自己课程的打卡音频
        course = Course.query.get(checkin.course_id)
        if not course or course.teacher_id != int(user_id):
            return jsonify({'error': '无权下载此音频'}), 403
    elif int(user_id) != checkin.user_id:
        # 学生只能下载自己的音频
        return jsonify({'error': '无权下载此音频'}), 403
    
    # 检查音频文件路径
    if not checkin.audio_file:
        return jsonify({'error': '音频文件不可用'}), 404
    
    audio_file_path = checkin.audio_file
    
    # 生成下载文件名
    download_name = f"checkin_{checkin_id}_{checkin.user.username}_{checkin.created_at.strftime('%Y%m%d')}.wav"
    
    # 检查文件是否存储在 Cloudinary
    if is_cloudinary_configured() and audio_file_path.startswith('audio/'):
        try:
            # 提取 public_id（去掉 audio/ 前缀）
            public_id = audio_file_path.replace('audio/', '', 1)
            # 移除文件扩展名（Cloudinary 的 public_id 不包含扩展名）
            if '.' in public_id:
                public_id = public_id.rsplit('.', 1)[0]
            
            # 从 Cloudinary 下载文件
            file_bytes = download_from_cloudinary(public_id, folder='audio', resource_type='raw')
            if file_bytes:
                # 使用 BytesIO 创建文件对象
                file_obj = BytesIO(file_bytes)
                return send_file(
                    file_obj,
                    mimetype='audio/wav',
                    as_attachment=True,
                    download_name=download_name
                )
        except Exception as e:
            print(f"从 Cloudinary 下载文件错误: {e}，回退到本地存储")
    
    # 回退到本地存储
    if not audio_file_path.startswith('audio/'):
        return jsonify({'error': '音频文件路径格式错误'}), 404
    
    # 构建完整文件路径
    file_path = os.path.join('uploads', audio_file_path)
    
    if not os.path.exists(file_path):
        return jsonify({'error': '音频文件不存在'}), 404
    
    return send_file(
        file_path,
        mimetype='audio/wav',
        as_attachment=True,
        download_name=download_name
    )

@app.route('/api/checkin/<int:checkin_id>/audio-url', methods=['GET'])
@jwt_required()
def get_checkin_audio_url(checkin_id):
    """
    获取打卡记录的音频URL（用于前端播放器）
    """
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    # 获取打卡记录
    checkin = Checkin.query.get(checkin_id)
    if not checkin:
        return jsonify({'error': '打卡记录不存在'}), 404
    
    # 权限检查
    if user.role == 'teacher':
        # 教师只能访问自己课程的打卡音频
        course = Course.query.get(checkin.course_id)
        if not course or course.teacher_id != int(user_id):
            return jsonify({'error': '无权访问此音频'}), 403
    elif int(user_id) != checkin.user_id:
        # 学生只能访问自己的音频
        return jsonify({'error': '无权访问此音频'}), 403
    
    # 返回音频URL
    if checkin.audio_file and checkin.audio_file.startswith('audio/'):
        audio_url = f"/api/audio/{checkin.audio_file}"
        return jsonify({
            'audio_url': audio_url,
            'checkin_id': checkin_id,
            'created_at': checkin.created_at.isoformat()
        })
    else:
        return jsonify({'error': '音频文件不可用'}), 404

@app.route('/api/admin/stats', methods=['GET'])
@jwt_required()
def get_admin_stats():
    """获取管理员统计数据"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    if not user or user.role != 'teacher':
        return jsonify({'error': '权限不足'}), 403
    
    try:
        # 总学生数
        total_students = User.query.filter_by(role='student').count()
        
        # 今日打卡数
        today = datetime.now().date()
        today_checkins = Checkin.query.filter(
            func.date(Checkin.created_at) == today
        ).count()
        
        # 平均分数
        avg_score_result = db.session.query(func.avg(Checkin.score)).filter(
            Checkin.score.isnot(None)
        ).scalar()
        average_score = round(avg_score_result) if avg_score_result else 0
        
        # 总课程数
        total_courses = Course.query.count()
        
        return jsonify({
            'total_students': total_students,
            'today_checkins': today_checkins,
            'average_score': average_score,
            'total_courses': total_courses
        }), 200
        
    except Exception as e:
        return jsonify({'error': f'获取统计数据失败: {str(e)}'}), 500

@app.route('/api/admin/recent-activities', methods=['GET'])
@jwt_required()
def get_recent_activities():
    """获取最近活动"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    if not user or user.role != 'teacher':
        return jsonify({'error': '权限不足'}), 403
    
    try:
        # 获取最近7天的打卡记录
        recent_checkins = db.session.query(Checkin, User, Course).join(
            User, Checkin.user_id == User.id
        ).join(
            Course, Checkin.course_id == Course.id
        ).filter(
            Checkin.created_at >= datetime.now() - timedelta(days=7)
        ).order_by(Checkin.created_at.desc()).limit(10).all()
        
        activities = []
        for checkin, student, course in recent_checkins:
            activities.append({
                'time': checkin.created_at.strftime('%Y-%m-%d %H:%M'),
                'student': student.username,
                'course': course.title,
                'score': checkin.score,
                'status': '已完成' if checkin.score else '待评分'
            })
        
        return jsonify(activities), 200
        
    except Exception as e:
        return jsonify({'error': f'获取最近活动失败: {str(e)}'}), 500

@app.route('/api/admin/charts/checkin-trend', methods=['GET'])
@jwt_required()
def get_checkin_trend_chart():
    """获取打卡趋势图表数据"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    if not user or user.role != 'teacher':
        return jsonify({'error': '权限不足'}), 403
    
    try:
        # 获取最近30天的打卡数据
        end_date = datetime.now().date()
        start_date = end_date - timedelta(days=30)
        
        # 按日期统计打卡数量
        daily_checkins = db.session.query(
            func.date(Checkin.created_at).label('date'),
            func.count(Checkin.id).label('count')
        ).filter(
            func.date(Checkin.created_at) >= start_date,
            func.date(Checkin.created_at) <= end_date
        ).group_by(
            func.date(Checkin.created_at)
        ).order_by('date').all()
        
        # 生成完整的日期序列
        dates = []
        counts = []
        current_date = start_date
        
        while current_date <= end_date:
            date_str = current_date.strftime('%Y-%m-%d')
            dates.append(date_str)
            
            # 查找对应日期的打卡数量
            count = 0
            for daily_checkin in daily_checkins:
                if daily_checkin.date == current_date:
                    count = daily_checkin.count
                    break
            
            counts.append(count)
            current_date += timedelta(days=1)
        
        return jsonify({
            'labels': dates,
            'data': counts
        }), 200
        
    except Exception as e:
        return jsonify({'error': f'获取打卡趋势数据失败: {str(e)}'}), 500

@app.route('/api/admin/charts/course-distribution', methods=['GET'])
@jwt_required()
def get_course_distribution_chart():
    """获取课程分布图表数据"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    if not user or user.role != 'teacher':
        return jsonify({'error': '权限不足'}), 403
    
    try:
        # 获取每个课程的打卡数量
        course_stats = db.session.query(
            Course.title,
            func.count(Checkin.id).label('checkin_count')
        ).outerjoin(
            Checkin, Course.id == Checkin.course_id
        ).group_by(
            Course.id, Course.title
        ).all()
        
        labels = []
        data = []
        
        for course_title, checkin_count in course_stats:
            labels.append(course_title)
            data.append(checkin_count)
        
        return jsonify({
            'labels': labels,
            'data': data
        }), 200
        
    except Exception as e:
        return jsonify({'error': f'获取课程分布数据失败: {str(e)}'}), 500

if __name__ == '__main__':
    with app.app_context():
        db.create_all()
        
        # 创建默认课程（如果不存在）
        default_course = Course.query.filter_by(title='国学诵读 - 第五节').first()
        if not default_course:
            # 创建默认教师用户
            teacher = User.query.filter_by(username='teacher').first()
            if not teacher:
                teacher = User(
                    username='teacher',
                    email='teacher@example.com',
                    password_hash=generate_password_hash('123456'),
                    role='teacher'
                )
                db.session.add(teacher)
                db.session.commit()
            
            # 创建默认课程
            default_course = Course(
                title='国学诵读 - 第五节',
                content='事虽小,勿擅为。事情虽然很小,也不能自作主张去做。如果自作主张去做了,那么你就有损为人子女应该遵守的本分了。不属于自己的东西,即便再小,也不能私自据为己有。如果私自将东西藏起来,父母亲知道后一定会很伤心。',
                teacher_id=teacher.id
            )
            db.session.add(default_course)
            db.session.commit()
            
            print("默认课程创建成功")
    
    # 生产环境由 gunicorn 启动，不运行 app.run()
    if __name__ == '__main__':
        # 仅在开发环境运行 Flask 开发服务器
        flask_env = os.getenv('FLASK_ENV', 'development')
        if flask_env != 'production':
    app.run(debug=True, host='0.0.0.0', port=5000)
