// 全局变量
let currentUser = null;
let currentToken = null;
let courses = [];
let assignments = [];
let checkinHistory = [];
let achievements = [];

// 录音相关变量
let mediaRecorder = null;
let audioChunks = [];
let isRecording = false;
let radarChart = null;

// 日历相关变量
let currentCalendarDate = new Date();
let calendarTasks = {}; // 存储每个日期的任务和课程
let calendarView = 'week'; // 'month' 或 'week' - 默认显示周视图

// 浏览器通知相关功能
let notificationPermission = 'default';
let notificationTimer = null;

// 请求通知权限
async function requestNotificationPermission() {
    if (!('Notification' in window)) {
        console.log('此浏览器不支持通知功能');
        return false;
    }
    
    if (Notification.permission === 'granted') {
        notificationPermission = 'granted';
        return true;
    } else if (Notification.permission !== 'denied') {
        const permission = await Notification.requestPermission();
        notificationPermission = permission;
        return permission === 'granted';
    }
    
    return false;
}

// 发送通知
function sendNotification(title, body, icon = '/static/favicon.png') {
    if (notificationPermission === 'granted') {
        const notification = new Notification(title, {
            body: body,
            icon: icon,
            badge: '/static/favicon.png',
            tag: 'assignment-reminder', // 使用相同tag避免重复通知
            requireInteraction: false,
            silent: false
        });
        
        // 点击通知时聚焦到窗口
        notification.onclick = function() {
            window.focus();
            notification.close();
        };
        
        // 5秒后自动关闭
        setTimeout(() => {
            notification.close();
        }, 5000);
        
        return notification;
    }
    return null;
}

// 检查即将到期的任务和今日未打卡任务
async function checkUpcomingDeadlines() {
    if (!currentToken || notificationPermission !== 'granted') {
        return;
    }
    
    try {
        const now = new Date();
        const today = now.toDateString();
        
        // 检查未完成的任务
        const urgentTasks = assignments.filter(assignment => {
            if (assignment.status === 'completed') return false;
            
            const dueDate = assignment.due_time ? new Date(assignment.due_time) : null;
            if (!dueDate) return false;
            
            const timeDiff = dueDate - now;
            
            // 24小时内到期
            return timeDiff > 0 && timeDiff <= 24 * 60 * 60 * 1000;
        });
        
        // 检查今日未打卡的任务
        const todayTasks = assignments.filter(assignment => {
            if (assignment.status === 'completed') return false;
            
            const dueDate = assignment.due_time ? new Date(assignment.due_time) : null;
            if (!dueDate) return false;
            
            const dueDateStr = dueDate.toDateString();
            return dueDateStr === today;
        });
        
        // 发送通知
        if (urgentTasks.length > 0) {
            const taskTitles = urgentTasks.map(task => task.title).join('、');
            sendNotification(
                '任务即将到期提醒',
                `您有${urgentTasks.length}个任务即将到期：${taskTitles}`
            );
        }
        
        if (todayTasks.length > 0) {
            const taskTitles = todayTasks.map(task => task.title).join('、');
            sendNotification(
                '今日任务提醒',
                `您今天有${todayTasks.length}个任务需要完成：${taskTitles}`
            );
        }
        
    } catch (error) {
        console.error('检查任务提醒错误：', error);
    }
}

// 启动通知检查定时器
function startNotificationCheck() {
    if (notificationTimer) {
        clearInterval(notificationTimer);
    }
    
    // 立即检查一次
    checkUpcomingDeadlines();
    
    // 每小时检查一次
    notificationTimer = setInterval(checkUpcomingDeadlines, 60 * 60 * 1000);
}

// 停止通知检查
function stopNotificationCheck() {
    if (notificationTimer) {
        clearInterval(notificationTimer);
        notificationTimer = null;
    }
}

// 更新任务提醒徽章
function updateNotificationBadge() {
    const badge = document.getElementById('notificationBadge');
    if (!badge) return;
    
    const now = new Date();
    
    // 计算未完成任务数量
    const urgentCount = assignments.filter(assignment => {
        if (assignment.status === 'completed') return false;
        
        const dueDate = assignment.due_time ? new Date(assignment.due_time) : null;
        if (!dueDate) return false;
        
        const timeDiff = dueDate - now;
        // 24小时内到期或已逾期
        return timeDiff <= 24 * 60 * 60 * 1000;
    }).length;
    
    if (urgentCount > 0) {
        badge.textContent = urgentCount;
        badge.style.display = 'inline-block';
        badge.classList.add('pulse-animation');
    } else {
        badge.style.display = 'none';
        badge.classList.remove('pulse-animation');
    }
}

// 页面加载时初始化通知
async function initializeNotifications() {
    const hasPermission = await requestNotificationPermission();
    if (hasPermission) {
        startNotificationCheck();
    }
}

// API基础URL配置
const API_BASE_URL = 'http://127.0.0.1:5000';

// 页面加载完成后初始化
document.addEventListener('DOMContentLoaded', function() {
    initializeApp();
});

// 初始化应用
function initializeApp() {
    // 检查是否已登录
    const token = localStorage.getItem('token');
    const user = localStorage.getItem('user');
    
    if (token && user) {
        currentToken = token;
        currentUser = JSON.parse(user);
        showAppPage();
        loadUserData();
    } else {
        showLoginPage();
    }
    
    // 绑定事件
    bindEvents();
}

// 绑定事件
function bindEvents() {
    // 登录表单
    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
        loginForm.addEventListener('submit', handleLogin);
    }
    
    // 注册表单
    const registerForm = document.getElementById('registerForm');
    if (registerForm) {
        registerForm.addEventListener('submit', handleRegister);
    }
    
    // 页面切换
    const showRegister = document.getElementById('showRegister');
    if (showRegister) {
        showRegister.addEventListener('click', showRegisterPage);
    }
    
    const showLogin = document.getElementById('showLogin');
    if (showLogin) {
        showLogin.addEventListener('click', showLoginPage);
    }
    
    // 绑定录音相关事件（如果元素存在）
    bindRecordingEvents();
}

// 绑定录音相关事件
function bindRecordingEvents() {
    // 录音按钮
    const recordBtn = document.getElementById('recordBtn');
    if (recordBtn) {
        recordBtn.removeEventListener('click', toggleRecording);
        recordBtn.addEventListener('click', toggleRecording);
    }
    
    // 播放按钮
    const playAudioBtn = document.getElementById('playAudioBtn');
    if (playAudioBtn) {
        playAudioBtn.removeEventListener('click', playAudio);
        playAudioBtn.addEventListener('click', playAudio);
    }
    
    // 提交录音按钮
    const submitRecordingBtn = document.getElementById('submitRecording');
    if (submitRecordingBtn) {
        submitRecordingBtn.removeEventListener('click', submitRecording);
        submitRecordingBtn.addEventListener('click', submitRecording);
    }
    
    // 重新录音按钮
    const reRecordBtn = document.getElementById('reRecordBtn');
    if (reRecordBtn) {
        reRecordBtn.removeEventListener('click', reRecord);
        reRecordBtn.addEventListener('click', reRecord);
    }
}

// 显示登录页面
function showLoginPage() {
    hideAllPages();
    document.getElementById('loginPage').classList.add('active');
}

// 显示注册页面
function showRegisterPage() {
    hideAllPages();
    document.getElementById('registerPage').classList.add('active');
}

// 显示主应用页面
function showAppPage() {
    hideAllPages();
    document.getElementById('appPage').classList.add('active');
    
    // 页面显示后，延迟绑定录音事件，确保DOM已加载
    setTimeout(() => {
        bindRecordingEvents();
    }, 100);
}

// 隐藏所有页面
function hideAllPages() {
    document.querySelectorAll('.page').forEach(page => {
        page.classList.remove('active');
    });
}

// 处理登录
async function handleLogin(e) {
    e.preventDefault();
    
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    const role = 'student'; // 前端登录页面固定为学生角色
    
    try {
        const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ username, password, role })
        });
        
        const data = await response.json();
        
        if (response.ok) {
            currentToken = data.access_token;
            currentUser = { username, role };
            
            localStorage.setItem('token', currentToken);
            localStorage.setItem('user', JSON.stringify(currentUser));
            
            // 学生直接进入应用页面（教师不能从此页面登录）
            if (role === 'teacher') {
                window.location.href = '/teacher';
            } else {
                showAppPage();
                loadUserData();
            }
        } else {
            alert('登录失败：' + (data.error || data.message || '未知错误'));
        }
    } catch (error) {
        console.error('登录错误：', error);
        alert('登录失败，请检查网络连接');
    }
}

// 处理注册
async function handleRegister(e) {
    e.preventDefault();
    
    const username = document.getElementById('regUsername').value;
    const email = document.getElementById('regEmail').value;
    const password = document.getElementById('regPassword').value;
    const role = 'student'; // 前端注册页面固定为学生角色
    
    try {
        const response = await fetch(`${API_BASE_URL}/api/auth/register`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ username, email, password, role })
        });
        
        const data = await response.json();
        
        if (response.ok) {
            alert('学生注册成功！请登录');
            showLoginPage();
        } else {
            alert('注册失败：' + data.message);
        }
    } catch (error) {
        console.error('注册错误：', error);
        alert('注册失败，请检查网络连接');
    }
}

// 加载用户数据
async function loadUserData() {
    if (!currentToken) return;
    
    try {
        // 加载课程
        await loadCourses();
        
        // 加载任务
        await loadAssignments();
        
        // 加载打卡记录
        await loadCheckinHistory();
        
        // 加载统计数据
        await loadUserStats();
        
        // 加载成就
        await loadAchievements();
        
        // 加载日历数据
        await loadCalendarData();
        
        // 更新用户信息
        updateUserInfo();
        
        // ✅ 静默检查并解锁符合条件的成就（页面加载时）
        await checkAchievements(true);
        
        // 初始化通知系统
        await initializeNotifications();
        
        // 更新通知徽章
        updateNotificationBadge();
        
    } catch (error) {
        console.error('加载用户数据错误：', error);
    }
}

// 加载课程
async function loadCourses() {
    try {
        const response = await fetch(`${API_BASE_URL}/api/courses`, {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (response.ok) {
            courses = await response.json();
            renderCourses();
        }
    } catch (error) {
        console.error('加载课程错误：', error);
    }
}

// 渲染课程列表
function renderCourses() {
    const coursesList = document.getElementById('coursesList');
    coursesList.innerHTML = '';
    
    if (courses.length === 0) {
        coursesList.innerHTML = `
            <div class="text-center text-muted py-4">
                <i class="fas fa-book-open fa-3x mb-3"></i>
                <p>暂无课程，请联系老师添加课程</p>
            </div>
        `;
        return;
    }
    
    courses.forEach(course => {
        const isCompleted = checkinHistory.some(checkin => 
            checkin.course_id === course.id && 
            new Date(checkin.created_at).toDateString() === new Date().toDateString()
        );
        
        const courseCard = document.createElement('div');
        courseCard.className = 'course-card';
        courseCard.innerHTML = `
            <div class="course-header">
                <h5 class="course-title">${course.title}</h5>
                <span class="course-status ${isCompleted ? 'completed' : 'pending'}">
                    ${isCompleted ? '已完成' : '待打卡'}
                </span>
            </div>
            <div class="course-content">
                ${course.content.substring(0, 100)}${course.content.length > 100 ? '...' : ''}
            </div>
            <div class="course-actions">
                <button class="btn btn-outline-primary btn-sm" onclick="viewCourse(${course.id})">
                    <i class="fas fa-eye"></i> 查看详情
                </button>
                ${!isCompleted ? `
                    <button class="btn btn-success btn-sm" onclick="startRecording(${course.id})">
                        <i class="fas fa-microphone"></i> 开始打卡
                    </button>
                ` : `
                    <button class="btn btn-outline-success btn-sm" disabled>
                        <i class="fas fa-check"></i> 已完成
                    </button>
                `}
            </div>
        `;
        
        coursesList.appendChild(courseCard);
    });
}

// 查看课程详情
function viewCourse(courseId) {
    const course = courses.find(c => c.id === courseId);
    if (course) {
        alert(`课程详情：\n\n${course.content}`);
    }
}

// 加载课程任务
async function loadAssignments() {
    try {
        const response = await fetch(`${API_BASE_URL}/api/assignments`, {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (response.ok) {
            assignments = await response.json();
            
            // 检查任务状态：如果任务有checkin_id但状态还是pending或overdue，自动更新为completed
            for (let assignment of assignments) {
                if (assignment.checkin_id && (assignment.status === 'pending' || assignment.status === 'overdue')) {
                    // 后端状态可能已更新，但前端数据不一致，更新本地状态
                    assignment.status = 'completed';
                    // 如果completed_at为空，设置为当前时间
                    if (!assignment.completed_at) {
                        assignment.completed_at = new Date().toISOString();
                    }
                }
            }
            
            renderAssignmentsList();
        }
    } catch (error) {
        console.error('加载任务错误：', error);
    }
}

// 渲染课程任务列表
function renderAssignments() {
    const assignmentsList = document.getElementById('assignmentsList');
    const tasksSection = document.querySelector('.tasks-section');
    if (!assignmentsList) return;
    
    assignmentsList.innerHTML = '';
    
    // 如果没有任务，隐藏整个任务区块
    if (assignments.length === 0) {
        if (tasksSection) {
            tasksSection.style.display = 'none';
        }
        return;
    }
    
    // 有任务时，显示任务区块
    if (tasksSection) {
        tasksSection.style.display = 'block';
    }
    
    assignments.forEach(assignment => {
        // 如果任务有checkin_id，说明已经打卡了，即使状态是pending也应该视为已完成
        const isCompleted = assignment.checkin_id || assignment.status === 'completed';
        const isOverdue = assignment.status === 'overdue';
        const dueDate = assignment.due_time ? new Date(assignment.due_time) : null;
        const now = new Date();
        const isUrgent = dueDate && !isCompleted && (dueDate - now) < 24 * 60 * 60 * 1000; // 距离截止不到24小时
        
        // 计算逾期天数
        let overdueDays = 0;
        let canMakeup = false;
        if (dueDate && !isCompleted && dueDate < now) {
            overdueDays = Math.floor((now - dueDate) / (24 * 60 * 60 * 1000));
            canMakeup = overdueDays <= 3; // 3天内可以补打卡
        }
        
        let statusBadge = '';
        if (isCompleted) {
            statusBadge = '<span class="badge bg-success">已完成</span>';
        } else if (isOverdue) {
            if (canMakeup) {
                statusBadge = `<span class="badge bg-warning">逾期${overdueDays}天（可补打卡）</span>`;
            } else {
                statusBadge = `<span class="badge bg-danger">逾期${overdueDays}天（不可补打卡）</span>`;
            }
        } else if (isUrgent) {
            statusBadge = '<span class="badge bg-warning">即将逾期</span>';
        } else {
            statusBadge = '<span class="badge bg-primary">进行中</span>';
        }
        
        const assignmentCard = document.createElement('div');
        assignmentCard.className = 'course-card';
        if (isOverdue) {
            assignmentCard.style.borderLeft = '4px solid #dc2626';
        } else if (isUrgent) {
            assignmentCard.style.borderLeft = '4px solid #d97706';
        }
        
        assignmentCard.innerHTML = `
            <div class="course-header">
                <h5 class="course-title">${assignment.title}</h5>
                ${statusBadge}
            </div>
            ${assignment.description ? `<p class="text-muted mb-2"><small>${assignment.description}</small></p>` : ''}
            <div class="course-content">
                ${assignment.course_content.substring(0, 100)}${assignment.course_content.length > 100 ? '...' : ''}
            </div>
            ${assignment.due_time ? `
                <div class="text-muted mt-2">
                    <i class="fas fa-clock"></i> 
                    截止时间：${new Date(assignment.due_time).toLocaleString('zh-CN')}
                </div>
            ` : ''}
            <div class="course-actions mt-3">
                <button class="btn btn-outline-primary btn-sm" onclick="viewAssignmentDetail(${assignment.id})">
                    <i class="fas fa-eye"></i> 查看详情
                </button>
                ${!isCompleted && !isOverdue ? `
                    <button class="btn btn-success btn-sm" onclick="startRecordingForAssignment(${assignment.id})">
                        <i class="fas fa-microphone"></i> 开始打卡
                    </button>
                ` : isCompleted ? `
                    <div class="d-flex gap-2">
                        <span class="btn btn-success btn-sm disabled">
                        <i class="fas fa-check"></i> 已完成
                        </span>
                        <button class="btn btn-outline-primary btn-sm" onclick="startPracticeForAssignment(${assignment.id})">
                            <i class="fas fa-dumbbell"></i> 继续练习
                    </button>
                    </div>
                ` : isOverdue && canMakeup ? `
                    <button class="btn btn-warning btn-sm" onclick="startRecordingForAssignment(${assignment.id})">
                        <i class="fas fa-clock"></i> 补打卡
                    </button>
                ` : isOverdue && !canMakeup ? `
                    <span class="btn btn-danger btn-sm disabled">
                        <i class="fas fa-ban"></i> 已逾期（不可补）
                    </span>
                ` : ''}
            </div>
        `;
        
        assignmentsList.appendChild(assignmentCard);
    });
    
    // 更新通知徽章
    updateNotificationBadge();
}

// 查看任务详情
async function viewAssignmentDetail(assignmentId) {
    try {
        const response = await fetch(`${API_BASE_URL}/api/assignments/${assignmentId}`, {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (response.ok) {
            const assignment = await response.json();
            alert(`任务详情：\n\n` +
                `标题：${assignment.title}\n` +
                `课程：${assignment.course_title}\n` +
                `内容：${assignment.course_content}\n` +
                `${assignment.description ? '说明：' + assignment.description + '\n' : ''}` +
                `开始时间：${assignment.start_time ? new Date(assignment.start_time).toLocaleString('zh-CN') : '立即开始'}\n` +
                `截止时间：${assignment.due_time ? new Date(assignment.due_time).toLocaleString('zh-CN') : '无限制'}\n` +
                `状态：${assignment.status === 'completed' ? '已完成' : assignment.status === 'overdue' ? '已逾期' : '待完成'}`
            );
        }
    } catch (error) {
        console.error('查看任务详情错误：', error);
    }
}

// 开始录音打卡（针对任务）
function startRecordingForAssignment(assignmentId) {
    const assignment = assignments.find(a => a.id === assignmentId);
    if (assignment) {
        // 检查任务是否已经有checkin_id（已打卡）
        if (assignment.checkin_id) {
            alert('该任务已经打卡完成，无需重复打卡！');
            // 刷新任务列表以更新显示状态
            loadAssignments();
            return;
        }
        // 存储当前任务ID，打卡成功后更新任务状态
        sessionStorage.setItem('currentAssignmentId', assignmentId);
        startRecording(assignment.course_id);
    }
}

// 开始练习（针对任务）
function startPracticeForAssignment(assignmentId) {
    const assignment = assignments.find(a => a.id === assignmentId);
    if (assignment) {
        // 设置练习模式标识
        sessionStorage.setItem('practiceMode', 'true');
        startRecording(assignment.course_id);
    }
}

// 完成任务
async function completeAssignment(assignmentId, checkinId) {
    try {
        // 验证参数
        if (!assignmentId) {
            console.error('任务ID不能为空');
            return;
        }
        
        // 确保 assignmentId 是整数
        const assignmentIdInt = parseInt(assignmentId);
        if (isNaN(assignmentIdInt)) {
            console.error('无效的任务ID:', assignmentId);
            return;
        }
        
        // 构建请求体，checkin_id 是可选的
        const requestBody = {};
        if (checkinId) {
            // 确保 checkinId 是整数
            const checkinIdInt = parseInt(checkinId);
            if (!isNaN(checkinIdInt)) {
                requestBody.checkin_id = checkinIdInt;
            }
        }
        
        const response = await fetch(`${API_BASE_URL}/api/assignments/${assignmentIdInt}/complete`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${currentToken}`
            },
            body: JSON.stringify(requestBody)
        });
        
        if (response.ok) {
            const result = await response.json();
            console.log('任务已标记为完成');
            // 立即更新本地任务状态
            const assignment = assignments.find(a => a.id === assignmentIdInt);
            if (assignment) {
                assignment.status = 'completed';
                assignment.completed_at = new Date().toISOString();
                if (checkinId) {
                    assignment.checkin_id = parseInt(checkinId);
                }
                if (result.is_makeup) {
                    assignment.is_makeup = true;
                }
            }
            // 刷新任务列表UI
            renderAssignmentsList();
            // 更新通知徽章
            updateNotificationBadge();
        } else {
            let errorMessage = '标记任务完成失败';
            try {
                const errorData = await response.json();
                errorMessage = errorData.error || errorMessage;
            } catch (e) {
                errorMessage = `服务器错误: ${response.status} ${response.statusText}`;
            }
            console.error('标记任务完成失败:', errorMessage);
            alert(errorMessage);
        }
    } catch (error) {
        console.error('标记任务完成错误：', error);
        alert('标记任务完成时发生错误，请稍后重试');
    }
}

// 开始练习（已完成任务的练习模式）
function startPractice(courseId, courseTitle) {
    const course = courses.find(c => c.id === courseId);
    if (!course) return;
    
    // 设置练习模式标识
    sessionStorage.setItem('practiceMode', 'true');
    startRecording(courseId, courseTitle);
}

// 开始录音
function startRecording(courseId, courseTitle = null) {
    const course = courses.find(c => c.id === courseId);
    if (!course) return;
    
    // 设置模态框内容
    const isPracticeMode = sessionStorage.getItem('practiceMode') === 'true';
    const modalTitle = isPracticeMode ? 
        `<i class="fas fa-dumbbell"></i> 练习模式 - ${course.title}` : 
        `<i class="fas fa-microphone"></i> 跟读打卡 - ${course.title}`;
    document.getElementById('recordingModalTitle').innerHTML = modalTitle;
    
    // 更新课程文字内容 - 使用新的main_text和explanation字段
    const recordingText = document.querySelector('.recording-text');
    if (recordingText) {
        // 如果有main_text字段，使用分离后的数据
        if (course.main_text && course.explanation) {
            recordingText.innerHTML = `
                <div class="main-text">${course.main_text}</div>
                <div class="explanation-text">${course.explanation}</div>
            `;
        } else {
            // 向后兼容：如果没有新字段，使用原来的content
            recordingText.textContent = course.content;
        }
    }
    
    // 重置录音状态
    resetRecordingState();
    document.getElementById('recordingStatus').style.display = 'none';
    document.getElementById('recordingResult').style.display = 'none';
    
    const recordBtn = document.getElementById('recordBtn');
    recordBtn.innerHTML = '<i class="fas fa-microphone"></i> 开始录音';
    recordBtn.className = 'btn btn-danger btn-lg';
    
    // 显示模态框
    const modal = new bootstrap.Modal(document.getElementById('recordingModal'));
    modal.show();
    
    // 保存当前课程ID和内容 - 使用main_text作为目标文本
    document.getElementById('recordingModal').dataset.courseId = courseId;
    document.getElementById('recordingModal').dataset.targetText = course.main_text || course.content;
    
    // 模态框显示后，重新绑定录音事件
    document.getElementById('recordingModal').addEventListener('shown.bs.modal', function() {
        bindRecordingEvents();
    }, { once: true });
}

// 切换录音状态
function toggleRecording() {
    if (!isRecording) {
        startRecordingProcess();
    } else {
        stopRecordingProcess();
    }
}

// 开始录音过程
async function startRecordingProcess() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorder = new MediaRecorder(stream);
        audioChunks = [];
        
        mediaRecorder.ondataavailable = (event) => {
            audioChunks.push(event.data);
        };
        
        mediaRecorder.onstop = () => {
            // ✅ 调用新的processRecording（不带参数）
            processRecording();
        };
        
        mediaRecorder.start();
        isRecording = true;
        
        // 更新UI
        document.getElementById('recordBtn').innerHTML = '<i class="fas fa-stop"></i>';
        document.getElementById('recordBtn').classList.add('recording');
        document.getElementById('recordingStatus').style.display = 'block';
        
    } catch (error) {
        console.error('录音失败：', error);
        alert('无法访问麦克风，请检查权限设置');
    }
}

// 停止录音过程
function stopRecordingProcess() {
    if (mediaRecorder && isRecording) {
        mediaRecorder.stop();
        mediaRecorder.stream.getTracks().forEach(track => track.stop());
        isRecording = false;
        
        // 更新UI
        document.getElementById('recordBtn').innerHTML = '<i class="fas fa-microphone"></i>';
        document.getElementById('recordBtn').classList.remove('recording');
        document.getElementById('recordingStatus').style.display = 'none';
    }
}

// 全局变量：保存最后一次录音
let lastRecordedAudio = null;
let lastRecordedAudioUrl = null;

// 加载打卡记录
async function loadCheckinHistory() {
    try {
        const response = await fetch(`${API_BASE_URL}/api/checkins`, {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (response.ok) {
            checkinHistory = await response.json();
            renderCheckinHistory();
        }
    } catch (error) {
        console.error('加载打卡记录错误：', error);
    }
}

// 渲染打卡记录
function renderCheckinHistory() {
    const checkinHistoryDiv = document.getElementById('checkinHistory');
    checkinHistoryDiv.innerHTML = '';
    
    if (checkinHistory.length === 0) {
        checkinHistoryDiv.innerHTML = `
            <div class="text-center text-muted py-4">
                <i class="fas fa-history fa-3x mb-3"></i>
                <p>还没有打卡记录</p>
            </div>
        `;
        return;
    }
    
    // 显示最近10条记录
    const recentCheckins = checkinHistory.slice(0, 10);
    
    recentCheckins.forEach(checkin => {
        const course = courses.find(c => c.id === checkin.course_id);
        const checkinDate = new Date(checkin.created_at);
        
        const checkinItem = document.createElement('div');
        checkinItem.className = 'checkin-item';
        checkinItem.innerHTML = `
            <div class="checkin-date">
                ${checkinDate.toLocaleDateString()}
            </div>
            <div class="checkin-course">
                ${course ? course.title : '未知课程'}
            </div>
            <div class="checkin-score">
                ${checkin.score} 分
            </div>
        `;
        
        checkinHistoryDiv.appendChild(checkinItem);
    });
}

// 加载用户统计
async function loadUserStats() {
    try {
        const response = await fetch(`${API_BASE_URL}/api/user/stats`, {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (response.ok) {
            const stats = await response.json();
            updateStats(stats);
        }
    } catch (error) {
        console.error('加载统计数据错误：', error);
    }
}

// 更新统计数据
function updateStats(stats) {
    document.getElementById('totalCheckins').textContent = stats.total_checkins || 0;
    document.getElementById('consecutiveDays').textContent = stats.consecutive_days || 0;
    document.getElementById('averageScore').textContent = Math.round(stats.average_score || 0);
    // 不使用后端的achievement_count，因为前端使用localStorage管理成就
    // updateAchievementStats()会正确更新成就数量
    
    // 更新进度条
    updateProgressBars(stats);
}

// 更新进度条
function updateProgressBars(stats) {
    const weekProgress = (stats.week_checkins || 0) / 7 * 100;
    const monthProgress = (stats.month_checkins || 0) / 30 * 100;
    
    document.getElementById('weekProgress').textContent = `${stats.week_checkins || 0}/7`;
    document.getElementById('monthProgress').textContent = `${stats.month_checkins || 0}/30`;
    document.getElementById('weekProgressBar').style.width = `${Math.min(weekProgress, 100)}%`;
    document.getElementById('monthProgressBar').style.width = `${Math.min(monthProgress, 100)}%`;
}

// 加载成就（从API获取数据）
async function loadAchievements() {
    try {
        const response = await fetch('/api/achievements', {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (response.ok) {
            const achievements = await response.json();
            renderAchievements(achievements);
        } else {
            console.error('加载成就失败：', response.statusText);
            renderAchievements([]);
        }
    } catch (error) {
        console.error('加载成就错误：', error);
        renderAchievements([]);
    }
}

// HEX 转 RGBA 辅助函数
function hexToRgba(hex, alpha) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// 渲染成就（使用 API 数据）
function renderAchievements(achievements = []) {
    const achievementsList = document.getElementById('achievementsList');
    if (!achievementsList) return;
    
    achievementsList.innerHTML = '';
    
    // 分离已解锁和未解锁的成就
    const unlockedAchievements = achievements.filter(achievement => achievement.unlocked);
    const lockedAchievements = achievements.filter(achievement => !achievement.unlocked);
    
    // 渲染已解锁的成就（默认展开）
    unlockedAchievements.forEach(achievement => {
        console.log(`渲染已解锁成就 ${achievement.name}:`, {
            key: achievement.key,
            isUnlocked: achievement.unlocked,
            unlockDate: achievement.unlocked_at
        });
        
        const achievementItem = document.createElement('div');
        achievementItem.className = `achievement-item unlocked`;
        
        // 构建HTML（不包含内联样式）
        const dateHtml = achievement.unlocked_at ? `<div class="achievement-date">📅 ${new Date(achievement.unlocked_at).toLocaleDateString('zh-CN')} 获得</div>` : '';
        
        achievementItem.innerHTML = `
            <div class="achievement-icon unlocked">
                <i class="${achievement.icon}"></i>
            </div>
            <div class="achievement-info">
                <h4>${achievement.name}</h4>
                <p>${achievement.description}</p>
                ${dateHtml}
            </div>
        `;
        
        // 设置对应的颜色（通过 JS 设置 style 属性，优先级高）
        const iconElement = achievementItem.querySelector('.achievement-icon');
        console.log(`设置勋章颜色: ${achievement.name} -> ${achievement.color}`);
        iconElement.style.setProperty('background', achievement.color, 'important');
        iconElement.style.setProperty('border-color', achievement.color, 'important');
        iconElement.style.setProperty('filter', 'none', 'important');
        // 计算光晕颜色（从 hex 转为 rgba）
        const glowColor = hexToRgba(achievement.color, 0.4);
        const glowColor2 = hexToRgba(achievement.color, 0.2);
        iconElement.style.setProperty('box-shadow', `0 0 20px ${glowColor}, 0 0 40px ${glowColor2}`, 'important');
        
        achievementsList.appendChild(achievementItem);
    });
    
    // 如果有未解锁的成就，创建折叠区域
    if (lockedAchievements.length > 0) {
        const lockedSection = document.createElement('div');
        lockedSection.className = 'locked-achievements-section';
        
        // 创建折叠按钮
        const toggleButton = document.createElement('button');
        toggleButton.className = 'btn btn-sm btn-outline-secondary locked-toggle-btn';
        toggleButton.innerHTML = `
            <i class="fas fa-chevron-down"></i> 
            未解锁成就 (${lockedAchievements.length})
        `;
        toggleButton.onclick = () => toggleLockedAchievements(lockedSection, toggleButton);
        
        // 创建未解锁成就容器
        const lockedContainer = document.createElement('div');
        lockedContainer.className = 'locked-achievements-container';
        lockedContainer.style.display = 'none';
        
        // 渲染未解锁的成就
        lockedAchievements.forEach(achievement => {
            console.log(`渲染未解锁成就 ${achievement.name}:`, {
                key: achievement.key,
                isUnlocked: achievement.unlocked
            });
            
            const achievementItem = document.createElement('div');
            achievementItem.className = `achievement-item locked`;
            
            achievementItem.innerHTML = `
                <div class="achievement-icon locked">
                    <i class="${achievement.icon}"></i>
                </div>
                <div class="achievement-info">
                    <h4>${achievement.name}</h4>
                    <p>${achievement.description}</p>
                </div>
            `;
            
            lockedContainer.appendChild(achievementItem);
        });
        
        lockedSection.appendChild(toggleButton);
        lockedSection.appendChild(lockedContainer);
        achievementsList.appendChild(lockedSection);
    }
    
    // 更新成就统计
    updateAchievementStats(achievements);
}

// 更新成就统计
function updateAchievementStats(achievements = []) {
    const totalAchievements = achievements.length;
    const unlockedCount = achievements.filter(a => a.unlocked).length;
    
    // 更新顶部成就统计卡片
    const achievementCountElement = document.getElementById('achievementCount');
    if (achievementCountElement) {
        achievementCountElement.textContent = `${unlockedCount}/${totalAchievements}`;
    }
}

// 切换未解锁成就的显示/隐藏
function toggleLockedAchievements(container, button) {
    const lockedContainer = container.querySelector('.locked-achievements-container');
    const isVisible = lockedContainer.style.display !== 'none';
    const icon = button.querySelector('i');
    
    if (isVisible) {
        lockedContainer.style.display = 'none';
        icon.className = 'fas fa-chevron-down';
    } else {
        lockedContainer.style.display = 'block';
        icon.className = 'fas fa-chevron-up';
    }
}

// 更新用户信息
function updateUserInfo() {
    if (currentUser) {
        document.getElementById('userName').textContent = currentUser.username;
        document.getElementById('userAvatar').textContent = currentUser.username.charAt(0).toUpperCase();
        
        // 更新连续打卡天数
        const consecutiveDays = parseInt(document.getElementById('consecutiveDays').textContent);
        document.getElementById('userStats').textContent = `连续打卡 ${consecutiveDays} 天`;
    }
}

// 退出登录
function logout() {
    if (confirm('确定要退出登录吗？')) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        currentToken = null;
        currentUser = null;
        showLoginPage();
    }
}

// 工具函数：格式化日期
function formatDate(date) {
    return new Date(date).toLocaleDateString('zh-CN');
}

// 工具函数：格式化时间
function formatTime(date) {
    return new Date(date).toLocaleTimeString('zh-CN');
}

// ==================== 打卡和录音功能 ====================

// 播放用户录音
let recordedAudioPlayer = null;
let isRecordedAudioPlaying = false;

function playRecordedAudio() {
    const playBtn = document.getElementById('playRecordedAudioBtn');
    
    if (!lastRecordedAudioUrl) {
        alert('没有可播放的录音');
        return;
    }
    
    // 如果正在播放，则暂停
    if (isRecordedAudioPlaying && recordedAudioPlayer) {
        recordedAudioPlayer.pause();
        isRecordedAudioPlaying = false;
        if (playBtn) {
            playBtn.innerHTML = '<i class="fas fa-play"></i> 播放我的录音';
        }
        return;
    }
    
    // 停止之前的播放
    if (recordedAudioPlayer) {
        recordedAudioPlayer.pause();
        recordedAudioPlayer = null;
    }
    
    recordedAudioPlayer = new Audio(lastRecordedAudioUrl);
    
    // 播放开始
    recordedAudioPlayer.play().then(() => {
        isRecordedAudioPlaying = true;
        if (playBtn) {
            playBtn.innerHTML = '<i class="fas fa-pause"></i> 暂停播放';
        }
    }).catch(error => {
        console.error('播放录音失败：', error);
        alert('播放录音失败');
    });
    
    // 播放结束后恢复按钮状态
    recordedAudioPlayer.onended = () => {
        isRecordedAudioPlaying = false;
        if (playBtn) {
            playBtn.innerHTML = '<i class="fas fa-play"></i> 播放我的录音';
        }
    };
}

// 重置录音状态
function resetRecordingState() {
    isRecording = false;
    audioChunks = [];
    
    // 清理录音回放数据
    if (lastRecordedAudioUrl) {
        URL.revokeObjectURL(lastRecordedAudioUrl);
        lastRecordedAudioUrl = null;
    }
    lastRecordedAudio = null;
    
    // 停止录音播放
    if (recordedAudioPlayer) {
        recordedAudioPlayer.pause();
        recordedAudioPlayer = null;
    }
    isRecordedAudioPlaying = false;
    
    // 隐藏结果区域
    document.getElementById('recordingResult').style.display = 'none';
    document.getElementById('recordingStatus').style.display = 'none';
    
    // 重置按钮状态
    const recordBtn = document.getElementById('recordBtn');
    recordBtn.innerHTML = '<i class="fas fa-microphone"></i> 开始录音';
    recordBtn.className = 'btn btn-danger btn-lg';
    
    // 重置评分显示
    document.getElementById('totalScore').textContent = '0';
    document.getElementById('recognizedText').textContent = '';
    document.getElementById('recognitionAccuracy').textContent = '0%';
    
    // 重置评分条
    ['accuracyScore', 'fluencyScore', 'emotionScore', 'rhythmScore'].forEach(id => {
        document.getElementById(id).style.width = '0%';
    });
    
    ['accuracyValue', 'fluencyValue', 'emotionValue', 'rhythmValue'].forEach(id => {
        document.getElementById(id).textContent = '0';
    });
}

// 全局音频播放器实例
let currentAudioPlayer = null;
let isAudioPlaying = false;

// 播放示范音频（带暂停控制）
function playAudio() {
    const playBtn = document.getElementById('playAudioBtn');
    
    // 如果正在播放，则暂停
    if (isAudioPlaying && currentAudioPlayer) {
        currentAudioPlayer.pause();
        isAudioPlaying = false;
        if (playBtn) {
            playBtn.innerHTML = '<i class="fas fa-play"></i> 播放示范';
        }
        return;
    }
    
    const courseId = document.getElementById('recordingModal').dataset.courseId;
    const course = courses.find(c => c.id == courseId);
    
    // 如果有示范音频URL，播放音频文件
    if (course && course.audio_url) {
        // 停止之前的播放
        if (currentAudioPlayer) {
            currentAudioPlayer.pause();
            currentAudioPlayer = null;
        }
        
        currentAudioPlayer = new Audio(course.audio_url);
        
        // 播放开始
        currentAudioPlayer.play().then(() => {
            isAudioPlaying = true;
            if (playBtn) {
                playBtn.innerHTML = '<i class="fas fa-pause"></i> 暂停示范';
            }
        }).catch(error => {
            console.error('播放音频失败：', error);
            // 如果无法播放音频文件，使用语音合成作为备选
            playTextToSpeech(course.main_text || course.content);
        });
        
        // 播放结束后恢复按钮状态
        currentAudioPlayer.onended = () => {
            isAudioPlaying = false;
            if (playBtn) {
                playBtn.innerHTML = '<i class="fas fa-play"></i> 播放示范';
            }
        };
    } else {
        // 使用浏览器语音合成
        const targetText = document.getElementById('recordingModal').dataset.targetText || '事虽小,勿擅为。';
        playTextToSpeech(targetText);
    }
}

// 使用浏览器语音合成播放文本
function playTextToSpeech(text) {
    if ('speechSynthesis' in window) {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'zh-CN';
        utterance.rate = 0.8;
        utterance.pitch = 1.0;
        speechSynthesis.speak(utterance);
    } else {
        alert('您的浏览器不支持语音播放功能');
    }
}

// 切换录音状态
async function toggleRecording() {
    if (!isRecording) {
        await startRecordingProcess();
    } else {
        stopRecordingProcess();
    }
}

// 处理录音结果
async function processRecording() {
    const audioBlob = new Blob(audioChunks, { type: 'audio/wav' });
    
    // ✅ 保存录音以便播放
    lastRecordedAudio = audioBlob;
    if (lastRecordedAudioUrl) {
        URL.revokeObjectURL(lastRecordedAudioUrl);
    }
    lastRecordedAudioUrl = URL.createObjectURL(audioBlob);
    
    try {
        // 显示加载状态
        document.getElementById('recordingResult').style.display = 'block';
        document.getElementById('recognizedText').textContent = '🎤 正在进行语音识别...';
        
        // 调用腾讯语音识别API
        const recognitionResult = await callTencentASR(audioBlob);
        
        // 更新状态
        document.getElementById('recognizedText').textContent = '🤖 正在AI智能评分...';
        
        // 进行AI评分
        const scoringResult = await performAIScoring(recognitionResult);
        
        // 显示结果
        displayScoringResults(recognitionResult, scoringResult);
        
        // 创建雷达图
        createRadarChart(scoringResult);
        
        // ✅ 不再自动提交，让用户可以重听、重录或手动提交
        // 用户可以：1. 播放录音 2. 重新录音 3. 手动提交打卡
        
    } catch (error) {
        console.error('处理录音失败:', error);
        
        // ❌ 隐藏结果区域，显示错误信息
        document.getElementById('recordingResult').style.display = 'none';
        
        // 显示友好的错误提示
        const errorMessage = error.message || '处理失败，请重新录音';
        showAlert(errorMessage, 'error');
        
        // 重置录音按钮状态
        document.getElementById('recordBtn').disabled = false;
        document.getElementById('recordBtn').innerHTML = '<i class="fas fa-microphone"></i> 开始录音';
    }
}

// 辅助函数：将ArrayBuffer转换为Base64（避免栈溢出）
function arrayBufferToBase64(arrayBuffer) {
    const uint8Array = new Uint8Array(arrayBuffer);
    const chunkSize = 8192;
    let binary = '';
    
    for (let i = 0; i < uint8Array.length; i += chunkSize) {
        const chunk = uint8Array.subarray(i, i + chunkSize);
        binary += String.fromCharCode.apply(null, chunk);
    }
    
    return btoa(binary);
}

// 辅助函数：将Blob转换为Base64
function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const base64 = reader.result.split(',')[1]; // 移除data:audio/wav;base64,前缀
            resolve(base64);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
}

// 调用腾讯语音识别API
async function callTencentASR(audioBlob) {
    // ✅ 验证音频数据
    if (!audioBlob || audioBlob.size === 0) {
        throw new Error('录音数据无效，请重新录音');
    }
    
    // ✅ 验证音频大小（至少1KB，确保有实际内容）
    if (audioBlob.size < 1024) {
        throw new Error('录音时间太短，请至少录制1秒');
    }
    
    try {
        // 将音频Blob转换为ArrayBuffer
        const arrayBuffer = await audioBlob.arrayBuffer();
        const base64Audio = arrayBufferToBase64(arrayBuffer);
        
        // 调用后端API进行语音识别
        const response = await fetch(`${API_BASE_URL}/api/speech/recognize`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${currentToken}`
            },
            body: JSON.stringify({
                audio_data: base64Audio,
                audio_format: 'wav',
                sample_rate: 16000
            })
        });
        
        if (response.ok) {
            const result = await response.json();
            
            // ✅ 验证识别结果
            if (!result.text || result.text.trim() === '') {
                throw new Error('语音识别失败，未能识别到文字内容');
            }
            
            return {
                text: result.text,
                confidence: result.confidence || 0.85,
                duration: result.duration || 3.0
            };
        } else {
            const error = await response.json();
            throw new Error(error.message || '语音识别API调用失败');
        }
        
    } catch (error) {
        console.error('语音识别失败:', error);
        // ❌ 不再返回模拟数据，直接抛出错误
        throw error;
    }
}

// AI评分算法
async function performAIScoring(recognitionResult) {
    // 获取目标文本
    const targetText = document.getElementById('recordingModal').dataset.targetText || '事虽小,勿擅为。';
    
    // 调用后端AI评分API
    try {
        const response = await fetch(`${API_BASE_URL}/api/ai/scoring`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${currentToken}`
            },
            body: JSON.stringify({
                recognition_text: recognitionResult.text,
                confidence: recognitionResult.confidence,
                duration: recognitionResult.duration,
                target_text: targetText
            })
        });
        
        if (response.ok) {
            const result = await response.json();
            return {
                accuracy: result.accuracy_score,
                fluency: result.fluency_score,
                emotion: result.emotion_score,
                rhythm: result.rhythm_score,
                total: result.total_score
            };
        } else {
            throw new Error('AI评分API调用失败');
        }
        
    } catch (error) {
        console.error('AI评分失败:', error);
        // 返回基于识别结果的简单评分
        return calculateSimpleScore(recognitionResult, targetText);
    }
}

// 简单评分算法（备选方案）
function calculateSimpleScore(recognitionResult, targetText = '事虽小,勿擅为。') {
    const recognizedText = recognitionResult.text;
    
    // 1. 发音准确度评分（基于文本匹配）
    const accuracy = calculateTextSimilarity(targetText, recognizedText);
    
    // 2. 语速流畅度评分（基于录音时长）
    const expectedDuration = targetText.length * 0.4; // 每个字预期0.4秒
    const actualDuration = recognitionResult.duration;
    const fluency = Math.max(0, 100 - Math.abs(actualDuration - expectedDuration) * 20);
    
    // 3. 情感表达评分（基于识别置信度）
    const emotion = Math.min(100, recognitionResult.confidence * 100 + 20);
    
    // 4. 节奏韵律评分（基于文本长度和时长比例）
    const rhythm = Math.min(100, (recognizedText.length / targetText.length) * 80 + 20);
    
    // 计算总分
    const total = Math.round((accuracy + fluency + emotion + rhythm) / 4);
    
    return {
        accuracy: Math.round(accuracy),
        fluency: Math.round(fluency),
        emotion: Math.round(emotion),
        rhythm: Math.round(rhythm),
        total: total
    };
}

// 计算文本相似度
function calculateTextSimilarity(text1, text2) {
    // 简单的编辑距离算法
    const len1 = text1.length;
    const len2 = text2.length;
    
    if (len1 === 0) return len2 === 0 ? 100 : 0;
    if (len2 === 0) return 0;
    
    // 创建矩阵
    const matrix = Array(len1 + 1).fill().map(() => Array(len2 + 1).fill(0));
    
    // 初始化
    for (let i = 0; i <= len1; i++) matrix[i][0] = i;
    for (let j = 0; j <= len2; j++) matrix[0][j] = j;
    
    // 填充矩阵
    for (let i = 1; i <= len1; i++) {
        for (let j = 1; j <= len2; j++) {
            const cost = text1[i - 1] === text2[j - 1] ? 0 : 1;
            matrix[i][j] = Math.min(
                matrix[i - 1][j] + 1,      // 删除
                matrix[i][j - 1] + 1,      // 插入
                matrix[i - 1][j - 1] + cost // 替换
            );
        }
    }
    
    const distance = matrix[len1][len2];
    const maxLen = Math.max(len1, len2);
    const similarity = ((maxLen - distance) / maxLen) * 100;
    
    return Math.max(0, similarity);
}

// 生成简单评语（前端备用）
function generateSimpleComment(scoringResult) {
    const total = scoringResult.total;
    const accuracy = scoringResult.accuracy;
    const fluency = scoringResult.fluency;
    const emotion = scoringResult.emotion;
    const rhythm = scoringResult.rhythm;
    
    let comment = "";
    
    if (total >= 90) {
        comment = "🌟 太棒了！你的表现非常出色！";
    } else if (total >= 80) {
        comment = "👍 很好！你的表现很不错！";
    } else if (total >= 70) {
        comment = "💪 不错！继续加油！";
    } else if (total >= 60) {
        comment = "📈 有进步！再接再厉！";
    } else {
        comment = "🎯 加油！相信你会越来越好！";
    }
    
    const strengths = [];
    if (accuracy >= 85) strengths.push("发音准确");
    if (fluency >= 85) strengths.push("语速流畅");
    if (emotion >= 85) strengths.push("情感丰富");
    if (rhythm >= 85) strengths.push("节奏优美");
    
    if (strengths.length > 0) {
        comment += ` 特别值得表扬的是：${strengths.join('、')}。`;
    }
    
    comment += " 继续保持这样的学习热情！";
    
    return comment;
}

// 显示评分结果
function displayScoringResults(recognitionResult, scoringResult, aiComment = null) {
    // 显示识别结果
    document.getElementById('recognizedText').textContent = recognitionResult.text;
    document.getElementById('recognitionAccuracy').textContent = 
        Math.round(recognitionResult.confidence * 100) + '%';
    
    // 显示总分
    document.getElementById('totalScore').textContent = scoringResult.total;
    
    // 显示各项评分
    const scoreItems = [
        { id: 'accuracy', value: scoringResult.accuracy },
        { id: 'fluency', value: scoringResult.fluency },
        { id: 'emotion', value: scoringResult.emotion },
        { id: 'rhythm', value: scoringResult.rhythm }
    ];
    
    scoreItems.forEach(item => {
        document.getElementById(item.id + 'Score').style.width = item.value + '%';
        document.getElementById(item.id + 'Value').textContent = item.value;
    });
    
    // 显示AI评语
    if (aiComment) {
        document.getElementById('aiCommentText').textContent = aiComment;
    } else {
        // 如果没有AI评语，生成一个简单的评语
        const simpleComment = generateSimpleComment(scoringResult);
        document.getElementById('aiCommentText').textContent = simpleComment;
    }
}

// 创建雷达图
function createRadarChart(scoringResult) {
    const ctx = document.getElementById('radarChart').getContext('2d');
    
    // 销毁现有图表
    if (radarChart) {
        radarChart.destroy();
    }
    
    radarChart = new Chart(ctx, {
        type: 'radar',
        data: {
            labels: ['发音准确度', '语速流畅度', '情感表达', '节奏韵律'],
            datasets: [{
                label: '本次评分',
                data: [
                    scoringResult.accuracy,
                    scoringResult.fluency,
                    scoringResult.emotion,
                    scoringResult.rhythm
                ],
                backgroundColor: 'rgba(79, 70, 229, 0.2)',
                borderColor: 'rgba(79, 70, 229, 1)',
                borderWidth: 2,
                pointBackgroundColor: 'rgba(79, 70, 229, 1)',
                pointBorderColor: '#fff',
                pointHoverBackgroundColor: '#fff',
                pointHoverBorderColor: 'rgba(79, 70, 229, 1)'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                r: {
                    beginAtZero: true,
                    max: 100,
                    ticks: {
                        stepSize: 20
                    }
                }
            },
            plugins: {
                legend: {
                    display: false
                }
            }
        }
    });
}

// 重新录音
function reRecord() {
    resetRecordingState();
}

// 提交打卡
async function submitRecording() {
    // 获取当前课程ID
    const courseId = parseInt(document.getElementById('recordingModal').dataset.courseId);
    const score = parseInt(document.getElementById('totalScore').textContent);
    const recognizedText = document.getElementById('recognizedText').textContent;
    
    if (!courseId) {
        showAlert('未找到课程信息，请重新打开录音界面', 'error');
        return;
    }
    
    if (!score || score === 0) {
        showAlert('请先完成录音并获得评分', 'error');
        return;
    }
    
    // 将音频数据转换为Base64
    let audioData = null;
    if (lastRecordedAudio) {
        try {
            audioData = await blobToBase64(lastRecordedAudio);
        } catch (error) {
            console.error('音频转换失败:', error);
        }
    }
    
    try {
        // 检查是否为练习模式
        const isPracticeMode = sessionStorage.getItem('practiceMode') === 'true';
        
        const response = await fetch(`${API_BASE_URL}/api/checkins`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${currentToken}`
            },
            body: JSON.stringify({
                course_id: courseId,
                score: score,
                recognition_text: recognizedText,
                audio_data: audioData,
                is_practice: isPracticeMode
            })
        });
        
        if (response.ok) {
            const result = await response.json();
            
            // 检查是否为练习模式
            const isPracticeMode = sessionStorage.getItem('practiceMode') === 'true';
            
            if (!isPracticeMode) {
            // 如果是通过任务打卡，标记任务为完成
            const assignmentId = sessionStorage.getItem('currentAssignmentId');
            if (assignmentId) {
                await completeAssignment(assignmentId, result.checkin_id);
                sessionStorage.removeItem('currentAssignmentId');
                // 重新加载任务列表，确保状态是最新的
                await loadAssignments();
                }
                
                // 正式打卡：刷新统计数据
                await loadCheckinHistory();
                await loadUserStats();
                await loadAchievements();
                await loadCalendarData();
            } else {
                // 练习模式：清除练习模式标识，不刷新统计数据
                sessionStorage.removeItem('practiceMode');
            }
            
            // 关闭模态框
            const modal = bootstrap.Modal.getInstance(document.getElementById('recordingModal'));
            if (modal) {
                modal.hide();
            }
            
            // 显示成功消息和AI评语
            const successMessage = isPracticeMode ? 
                '🎯 练习完成！继续努力！' : 
                '🎉 打卡成功！继续加油！';
            
            // 如果有AI评语，显示更详细的消息
            if (result.ai_comment) {
                showAlert(`${successMessage}\n\n🤖 AI评语：${result.ai_comment}`, 'success');
        } else {
                showAlert(successMessage, 'success');
            }
        } else {
            // 处理错误响应
            const errorData = await response.json();
            const errorMessage = errorData.error || '打卡失败，请重试';
            
            // 如果是重复打卡错误，检查是否需要更新任务状态
            if (errorMessage.includes('今日已打卡') || errorMessage.includes('重复打卡')) {
                const assignmentId = sessionStorage.getItem('currentAssignmentId');
                if (assignmentId) {
                    // 确保打卡历史记录已加载
                    if (checkinHistory.length === 0) {
                        await loadCheckinHistory();
                    }
                    
                    // 查询今日该课程的打卡记录
                    const today = new Date().toDateString();
                    const todayCheckin = checkinHistory.find(checkin => 
                        checkin.course_id === courseId && 
                        new Date(checkin.created_at).toDateString() === today
                    );
                    
                    if (todayCheckin) {
                        // 如果找到今日打卡记录，自动更新任务状态
                        await completeAssignment(assignmentId, todayCheckin.id);
                        sessionStorage.removeItem('currentAssignmentId');
                        // 刷新任务列表
                        await loadAssignments();
                        // 显示提示信息
                        showAlert('任务状态已自动更新为已完成', 'success');
                    }
                }
            }
            
            // 关闭模态框
            const modal = bootstrap.Modal.getInstance(document.getElementById('recordingModal'));
            if (modal) {
                modal.hide();
            }
            
            // 显示错误消息
            showAlert(errorMessage, 'danger');
        }
        
        // 检查并显示成就（延迟500ms让模态框先关闭）
        setTimeout(() => {
            checkAchievements();
        }, 500);
        
    } catch (error) {
        console.error('提交打卡失败:', error);
        showAlert('提交失败，请检查网络连接', 'error');
    }
}

// 显示提示消息
function showAlert(message, type = 'info') {
    // 创建提示元素
    const alertDiv = document.createElement('div');
    alertDiv.className = `alert alert-${type === 'error' ? 'danger' : type} alert-dismissible fade show`;
    alertDiv.style.position = 'fixed';
    alertDiv.style.top = '20px';
    alertDiv.style.right = '20px';
    alertDiv.style.zIndex = '9999';
    alertDiv.style.minWidth = '300px';
    
    alertDiv.innerHTML = `
        ${message}
        <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
    `;
    
    document.body.appendChild(alertDiv);
    
    // 自动移除
    setTimeout(() => {
        if (alertDiv.parentNode) {
            alertDiv.parentNode.removeChild(alertDiv);
        }
    }, 5000);
}

// ==================== 勋章系统 ====================

// 勋章配置
const achievementConfig = {
    'first_checkin': {
        id: 1,
        name: '初出茅庐',
        description: '完成第一次打卡',
        icon: 'fas fa-seedling',
        color: '#10b981'
    },
    'week_streak': {
        id: 2,
        name: '坚持不懈',
        description: '连续打卡7天',
        icon: 'fas fa-fire',
        color: '#ef4444'
    },
    'month_streak': {
        id: 3,
        name: '持之以恒',
        description: '连续打卡30天',
        icon: 'fas fa-calendar-alt',
        color: '#8b5cf6'
    },
    'score_80': {
        id: 4,
        name: '学有所成',
        description: '连续5次打卡平均分达到80分',
        icon: 'fas fa-star',
        color: '#f59e0b'
    },
    'score_90': {
        id: 5,
        name: '精益求精',
        description: '连续5次打卡平均分达到90分',
        icon: 'fas fa-crown',
        color: '#ffd700'
    },
    'all_courses': {
        id: 6,
        name: '博学多才',
        description: '完成所有课程',
        icon: 'fas fa-graduation-cap',
        color: '#06b6d4'
    }
};

// 显示勋章获得动画 (Keep风格)
function showAchievementModal(achievementKey) {
    const achievement = achievementConfig[achievementKey];
    if (!achievement) return;
    
    // 更新勋章信息
    document.getElementById('badgeIcon').innerHTML = `<i class="${achievement.icon}"></i>`;
    document.getElementById('achievementName').textContent = achievement.name;
    document.getElementById('achievementDesc').textContent = achievement.description;
    
    // 显示模态框
    const modal = document.getElementById('achievementModal');
    modal.classList.add('show');
    
    // 创建Keep风格的粒子效果
    createKeepParticles();
    
    // 播放音效
    playAchievementSound();
}

// 关闭勋章模态框
function closeAchievementModal() {
    const modal = document.getElementById('achievementModal');
    modal.classList.remove('show');
    
    // 清除粒子
    const particlesContainer = document.getElementById('particlesContainer');
    if (particlesContainer) {
        particlesContainer.innerHTML = '';
    }
}

// 创建Keep风格的粒子效果
function createKeepParticles() {
    const container = document.getElementById('particlesContainer');
    if (!container) return;
    
    container.innerHTML = ''; // 清空之前的粒子
    
    const particleCount = 50; // 粒子数量
    const colors = ['#FFD700', '#FFA500', '#FFED4E'];
    
    for (let i = 0; i < particleCount; i++) {
        setTimeout(() => {
            const particle = document.createElement('div');
            particle.className = 'particle-keep';
            
            // 随机位置（从勋章中心向外扩散）
            const angle = (Math.PI * 2 * Math.random());
            const distance = 20 + Math.random() * 30;
            const startX = 140 + Math.cos(angle) * distance; // 140是容器中心
            const startY = 140 + Math.sin(angle) * distance;
            
            particle.style.left = startX + 'px';
            particle.style.top = startY + 'px';
            
            // 随机颜色
            const color = colors[Math.floor(Math.random() * colors.length)];
            particle.style.background = color;
            particle.style.boxShadow = `0 0 10px ${color}`;
            
            // 随机运动方向
            const moveAngle = angle + (Math.random() - 0.5) * Math.PI / 4;
            const moveDistance = 80 + Math.random() * 100;
            const tx = Math.cos(moveAngle) * moveDistance;
            const ty = Math.sin(moveAngle) * moveDistance - 50; // 向上偏移
            
            particle.style.setProperty('--tx', tx + 'px');
            particle.style.setProperty('--ty', ty + 'px');
            
            container.appendChild(particle);
            
            // 3秒后移除粒子
            setTimeout(() => {
                if (particle.parentNode) {
                    particle.parentNode.removeChild(particle);
                }
            }, 3000);
        }, i * 30); // 每个粒子间隔30ms
    }
}

// 播放成就音效
function playAchievementSound() {
    // 使用Web Audio API创建简单的音效
    try {
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        
        // 创建上升音调
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);
        
        oscillator.frequency.value = 523.25; // C5
        oscillator.type = 'sine';
        
        gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
        
        oscillator.start(audioContext.currentTime);
        oscillator.stop(audioContext.currentTime + 0.5);
        
        // 第二个音符
        setTimeout(() => {
            const osc2 = audioContext.createOscillator();
            const gain2 = audioContext.createGain();
            
            osc2.connect(gain2);
            gain2.connect(audioContext.destination);
            
            osc2.frequency.value = 659.25; // E5
            osc2.type = 'sine';
            
            gain2.gain.setValueAtTime(0.3, audioContext.currentTime);
            gain2.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
            
            osc2.start(audioContext.currentTime);
            osc2.stop(audioContext.currentTime + 0.5);
        }, 150);
        
        // 第三个音符
        setTimeout(() => {
            const osc3 = audioContext.createOscillator();
            const gain3 = audioContext.createGain();
            
            osc3.connect(gain3);
            gain3.connect(audioContext.destination);
            
            osc3.frequency.value = 783.99; // G5
            osc3.type = 'sine';
            
            gain3.gain.setValueAtTime(0.3, audioContext.currentTime);
            gain3.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.8);
            
            osc3.start(audioContext.currentTime);
            osc3.stop(audioContext.currentTime + 0.8);
        }, 300);
    } catch (error) {
        console.log('音效播放失败:', error);
    }
}

// 检查是否获得新成就
// silent: 静默模式，批量解锁但不显示弹窗（用于页面加载时）
async function checkAchievements(silent = false) {
    try {
        // 获取用户统计数据
        const statsResponse = await fetch(`${API_BASE_URL}/api/user/stats`, {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (!statsResponse.ok) return;
        
        const stats = await statsResponse.json();
        
        // 获取打卡历史记录（用于计算最近5次平均分）
        const checkinsResponse = await fetch(`${API_BASE_URL}/api/checkins`, {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        let recentCheckins = [];
        if (checkinsResponse.ok) {
            const allCheckins = await checkinsResponse.json();
            // 获取最近5次打卡
            recentCheckins = allCheckins.slice(0, 5);
        }
        
        // 检查各种成就条件
        const newAchievements = [];
        
        // 检查各种成就条件（异步）
        const hasFirstCheckin = await hasAchievement('first_checkin');
        const hasWeekStreak = await hasAchievement('week_streak');
        const hasMonthStreak = await hasAchievement('month_streak');
        const hasScore80 = await hasAchievement('score_80');
        const hasScore90 = await hasAchievement('score_90');
        
        // 首次打卡成就
        console.log('检查首次打卡成就:', {
            total_checkins: stats.total_checkins,
            hasAchievement: hasFirstCheckin,
            shouldUnlock: stats.total_checkins >= 1 && !hasFirstCheckin,
            silent: silent
        });
        if (stats.total_checkins >= 1 && !hasFirstCheckin) {
            newAchievements.push('first_checkin');
        }
        
        // 连续7天打卡
        if (stats.consecutive_days >= 7 && !hasWeekStreak) {
            newAchievements.push('week_streak');
        }
        
        // 连续30天打卡
        if (stats.consecutive_days >= 30 && !hasMonthStreak) {
            newAchievements.push('month_streak');
        }
        
        // 最近5次打卡平均分80分
        if (recentCheckins.length >= 5 && !hasScore80) {
            const avgScore = recentCheckins.reduce((sum, c) => sum + c.score, 0) / recentCheckins.length;
            if (avgScore >= 80) {
                newAchievements.push('score_80');
            }
        }
        
        // 最近5次打卡平均分90分
        if (recentCheckins.length >= 5 && !hasScore90) {
            const avgScore = recentCheckins.reduce((sum, c) => sum + c.score, 0) / recentCheckins.length;
            if (avgScore >= 90) {
                newAchievements.push('score_90');
            }
        }
        
        // 处理新成就
        if (newAchievements.length > 0) {
            if (silent) {
                // 静默模式：批量解锁所有成就，不显示弹窗
                console.log('静默解锁成就:', newAchievements);
                for (const achievementKey of newAchievements) {
                    await markAchievementAsShown(achievementKey);
                }
                // 刷新勋章墙显示
                await loadAchievements();
            } else {
                // 正常模式：显示第一个新成就的弹窗
                markAchievementAsShown(newAchievements[0]);
                showAchievementModal(newAchievements[0]);
            }
        }
        
    } catch (error) {
        console.error('检查成就失败:', error);
    }
}

// 检查是否已经获得某个成就（从API获取）
async function hasAchievement(achievementKey) {
    try {
        const response = await fetch('/api/achievements', {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (response.ok) {
            const achievements = await response.json();
            const achievement = achievements.find(a => a.key === achievementKey);
            return achievement ? achievement.unlocked : false;
        }
        return false;
    } catch (error) {
        console.error('检查成就状态失败：', error);
        return false;
    }
}

// 标记成就为已显示（解锁成就）
async function markAchievementAsShown(achievementKey) {
    try {
        console.log('解锁成就:', achievementKey);
        
        const response = await fetch('/api/achievements', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${currentToken}`
            },
            body: JSON.stringify({
                achievement_key: achievementKey
            })
        });
        
        if (response.ok) {
            const result = await response.json();
            console.log('成就解锁成功:', result);
            
            // 刷新成就列表，显示点亮效果
            setTimeout(() => {
                loadAchievements();
            }, 500);
        } else {
            console.error('成就解锁失败:', response.statusText);
        }
    } catch (error) {
        console.error('解锁成就失败:', error);
    }
}

// ==================== 日历功能 ====================

// 切换日历视图
function switchCalendarView(view) {
    calendarView = view;
    
    // 更新按钮状态
    document.querySelectorAll('.view-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    event.target.closest('.view-btn').classList.add('active');
    
    // 重新渲染日历
    if (view === 'month') {
        renderCalendar();
    } else {
        renderWeekCalendar();
    }
}

// 上一个周期（月或周）
function previousPeriod() {
    if (calendarView === 'month') {
        previousMonth();
    } else {
        previousWeek();
    }
}

// 下一个周期（月或周）
function nextPeriod() {
    if (calendarView === 'month') {
        nextMonth();
    } else {
        nextWeek();
    }
}

// 渲染日历
function renderCalendar() {
    const year = currentCalendarDate.getFullYear();
    const month = currentCalendarDate.getMonth();
    
    // 更新月份显示
    const monthNames = ['1月', '2月', '3月', '4月', '5月', '6月', 
                        '7月', '8月', '9月', '10月', '11月', '12月'];
    document.getElementById('calendarMonth').textContent = `${year}年${monthNames[month]}`;
    
    // 获取该月第一天和最后一天
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    
    // 获取第一天是星期几（0=周日，1=周一，...）
    const firstDayOfWeek = firstDay.getDay();
    
    // 获取该月天数
    const daysInMonth = lastDay.getDate();
    
    // 获取上个月的天数
    const prevMonthLastDay = new Date(year, month, 0).getDate();
    
    // 清空日历
    const calendarDays = document.getElementById('calendarDays');
    calendarDays.innerHTML = '';
    calendarDays.classList.remove('week-view');
    
    // 添加上个月的日期（占位）
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
        const day = prevMonthLastDay - i;
        const dayElement = createDayElement(day, 'other-month');
        calendarDays.appendChild(dayElement);
    }
    
    // 添加当月的日期
    const today = new Date();
    for (let day = 1; day <= daysInMonth; day++) {
        const date = new Date(year, month, day);
        const dateStr = formatDate(date);
        
        let classes = '';
        
        // 判断是否是今天
        if (date.toDateString() === today.toDateString()) {
            classes += ' today';
        }
        
        // 判断是否有任务或打卡记录
        const dayData = calendarTasks[dateStr];
        if (dayData && (dayData.tasks.length > 0 || dayData.checkins.length > 0)) {
            classes += ' has-tasks';
            
            // 如果有打卡记录，添加特殊样式
            if (dayData.checkins.length > 0) {
                classes += ' has-checkins';
            }
            
            // 判断是否有过期任务
            const hasOverdue = dayData.tasks.some(task => {
                const deadline = new Date(task.deadline);
                return task.status !== 'completed' && deadline < today;
            });
            
            if (hasOverdue) {
                classes += ' overdue';
            }
        }
        
        const dayElement = createDayElement(day, classes, dateStr);
        
        // 添加任务数量徽章
        if (dayData && (dayData.tasks.length > 0 || dayData.checkins.length > 0)) {
            const totalCount = dayData.tasks.length + dayData.checkins.length;
            if (totalCount > 0) {
                const badge = document.createElement('div');
                badge.className = 'calendar-day-badge';
                badge.textContent = totalCount;
                dayElement.appendChild(badge);
            }
        }
        
        calendarDays.appendChild(dayElement);
    }
    
    // 添加下个月的日期（补齐6行）
    const totalCells = firstDayOfWeek + daysInMonth;
    const remainingCells = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);
    
    for (let day = 1; day <= remainingCells; day++) {
        const dayElement = createDayElement(day, 'other-month');
        calendarDays.appendChild(dayElement);
    }
}

// 创建日期元素
function createDayElement(day, classes, dateStr) {
    const dayElement = document.createElement('div');
    dayElement.className = 'calendar-day' + (classes ? ' ' + classes : '');
    
    const dayNumber = document.createElement('div');
    dayNumber.className = 'calendar-day-number';
    dayNumber.textContent = day;
    
    dayElement.appendChild(dayNumber);
    
    // 如果有日期字符串，添加点击事件
    if (dateStr) {
        dayElement.style.cursor = 'pointer';
        dayElement.onclick = () => showDayDetail(dateStr);
    }
    
    return dayElement;
}

// 渲染周视图
function renderWeekCalendar() {
    const year = currentCalendarDate.getFullYear();
    const month = currentCalendarDate.getMonth();
    const day = currentCalendarDate.getDate();
    
    // 获取当前日期所在周的周日（本周第一天）
    const currentDate = new Date(year, month, day);
    const dayOfWeek = currentDate.getDay(); // 0=周日，1=周一，...
    const weekStart = new Date(currentDate);
    weekStart.setDate(currentDate.getDate() - dayOfWeek);
    
    // 计算周结束日期
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    
    // 更新标题显示
    const startMonth = weekStart.getMonth() + 1;
    const startDay = weekStart.getDate();
    const endMonth = weekEnd.getMonth() + 1;
    const endDay = weekEnd.getDate();
    
    if (startMonth === endMonth) {
        document.getElementById('calendarMonth').textContent = 
            `${year}年${startMonth}月${startDay}日 - ${endDay}日`;
    } else {
        document.getElementById('calendarMonth').textContent = 
            `${year}年${startMonth}月${startDay}日 - ${endMonth}月${endDay}日`;
    }
    
    // 清空日历
    const calendarDays = document.getElementById('calendarDays');
    calendarDays.innerHTML = '';
    calendarDays.classList.add('week-view');
    
    // 渲染这一周的7天
    const today = new Date();
    for (let i = 0; i < 7; i++) {
        const date = new Date(weekStart);
        date.setDate(weekStart.getDate() + i);
        const dateStr = formatDate(date);
        
        const dayElement = document.createElement('div');
        dayElement.className = 'calendar-day week-view-day';
        
        // 判断是否是今天
        if (date.toDateString() === today.toDateString()) {
            dayElement.classList.add('today');
        }
        
        // 判断是否有任务、课程或打卡记录
        const dayData = calendarTasks[dateStr];
        if (dayData && (dayData.tasks.length > 0 || dayData.courses.length > 0 || dayData.checkins.length > 0)) {
            // 如果有打卡记录，添加特殊样式
            if (dayData.checkins.length > 0) {
                dayElement.classList.add('has-checkins');
            }
            
            // 检查是否有逾期任务
            const hasOverdue = dayData.tasks.some(task => {
                return task.status !== 'completed' && new Date(task.deadline) < new Date();
            });
            
            if (hasOverdue) {
                dayElement.classList.add('overdue');
            } else {
                dayElement.classList.add('has-tasks');
            }
            
            // 添加任务数量徽章
            const totalCount = dayData.tasks.length + dayData.courses.length + dayData.checkins.length;
            const badge = document.createElement('div');
            badge.className = 'calendar-day-badge';
            badge.textContent = totalCount;
            dayElement.appendChild(badge);
            
            // 添加底部圆点
            const dot = document.createElement('div');
            dot.className = 'calendar-day-dot';
            dayElement.appendChild(dot);
        }
        
        // 日期数字
        const dayNumber = document.createElement('div');
        dayNumber.className = 'calendar-day-number';
        dayNumber.textContent = date.getDate();
        dayElement.insertBefore(dayNumber, dayElement.firstChild);
        
        // 星期文字
        const weekdayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
        const weekdayText = document.createElement('div');
        weekdayText.style.fontSize = '0.75rem';
        weekdayText.style.color = '#6b7280';
        weekdayText.style.marginTop = '4px';
        weekdayText.textContent = weekdayNames[date.getDay()];
        dayElement.insertBefore(weekdayText, dayNumber.nextSibling);
        
        // 添加点击事件
        dayElement.style.cursor = 'pointer';
        dayElement.onclick = () => showDayDetail(dateStr);
        
        calendarDays.appendChild(dayElement);
    }
}

// 上一周
function previousWeek() {
    currentCalendarDate.setDate(currentCalendarDate.getDate() - 7);
    renderWeekCalendar();
}

// 下一周
function nextWeek() {
    currentCalendarDate.setDate(currentCalendarDate.getDate() + 7);
    renderWeekCalendar();
}

// 上一个月
function previousMonth() {
    currentCalendarDate.setMonth(currentCalendarDate.getMonth() - 1);
    renderCalendar();
}

// 下一个月
function nextMonth() {
    currentCalendarDate.setMonth(currentCalendarDate.getMonth() + 1);
    renderCalendar();
}

// 格式化日期为 YYYY-MM-DD
function formatDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

// 加载日历数据（整合任务、课程和打卡记录）
async function loadCalendarData() {
    calendarTasks = {};
    
    // 整合任务数据
    assignments.forEach(task => {
        const dateStr = task.due_time ? task.due_time.split('T')[0] : null;
        if (dateStr) {
            if (!calendarTasks[dateStr]) {
                calendarTasks[dateStr] = { tasks: [], courses: [], checkins: [] };
            }
            calendarTasks[dateStr].tasks.push(task);
        }
    });
    
    // 整合课程数据（只在有相关作业的日期显示课程）
    courses.forEach(course => {
        // 查找该课程相关的任务
        const relatedTasks = assignments.filter(task => task.course_id === course.id);
        relatedTasks.forEach(task => {
            const dateStr = task.due_time ? task.due_time.split('T')[0] : null;
            if (dateStr) {
                if (!calendarTasks[dateStr]) {
                    calendarTasks[dateStr] = { tasks: [], courses: [], checkins: [] };
                }
                // 避免重复添加课程
                if (!calendarTasks[dateStr].courses.find(c => c.id === course.id)) {
                    calendarTasks[dateStr].courses.push(course);
                }
            }
        });
    });
    
    // 整合打卡记录数据
    checkinHistory.forEach(checkin => {
        const checkinDate = new Date(checkin.created_at);
        const dateStr = formatDate(checkinDate);
        
        if (!calendarTasks[dateStr]) {
            calendarTasks[dateStr] = { tasks: [], courses: [], checkins: [] };
        }
        calendarTasks[dateStr].checkins.push(checkin);
    });
    
    // 渲染日历（根据当前视图设置）
    if (calendarView === 'week') {
        renderWeekCalendar();
    } else {
        renderCalendar();
    }
    // 注意：不要调用 renderAssignmentsList()，因为会覆盖任务状态更新
}

// 渲染任务列表
function renderAssignmentsList() {
    const listContainer = document.getElementById('assignmentsList');
    if (!listContainer) return;
    
    if (assignments.length === 0) {
        listContainer.innerHTML = `
            <div class="empty-state">
                <i class="fas fa-tasks"></i>
                <p>暂无任务</p>
            </div>
        `;
        return;
    }
    
    listContainer.innerHTML = '';
    const today = new Date();
    
    // 按日期分组任务
    const tasksByDate = {};
    console.log('所有任务:', assignments);
    assignments.forEach(task => {
        const deadline = task.due_time ? new Date(task.due_time) : new Date();
        const dateStr = deadline.toISOString().split('T')[0]; // YYYY-MM-DD格式
        
        console.log(`任务 ${task.id}: ${task.course_title}, 截止时间: ${task.due_time}, 日期: ${dateStr}`);
        
        if (!tasksByDate[dateStr]) {
            tasksByDate[dateStr] = [];
        }
        tasksByDate[dateStr].push(task);
    });
    
    console.log('任务分组结果:', tasksByDate);
    
    
    // 按日期排序（最新的在前）
    const sortedDates = Object.keys(tasksByDate).sort((a, b) => new Date(b) - new Date(a));
    
    sortedDates.forEach(dateStr => {
        const tasks = tasksByDate[dateStr];
        const date = new Date(dateStr + 'T00:00:00');
        
        // 创建日期分隔符
        const dateSeparator = document.createElement('div');
        dateSeparator.className = 'date-separator';
        
        const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
        const year = date.getFullYear();
        const month = date.getMonth() + 1;
        const day = date.getDate();
        const weekday = weekdays[date.getDay()];
        
        // 判断是否是今天、昨天、明天
        const todayStr = today.toISOString().split('T')[0];
        const yesterday = new Date(today);
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayStr = yesterday.toISOString().split('T')[0];
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);
        const tomorrowStr = tomorrow.toISOString().split('T')[0];
        
        let dateLabel = `${year}年${month}月${day}日 ${weekday}`;
        if (dateStr === todayStr) {
            dateLabel = `今天 ${weekday}`;
        } else if (dateStr === yesterdayStr) {
            dateLabel = `昨天 ${weekday}`;
        } else if (dateStr === tomorrowStr) {
            dateLabel = `明天 ${weekday}`;
        }
        
        dateSeparator.innerHTML = `
            <div class="date-separator-content">
                <div class="date-separator-line"></div>
                <div class="date-separator-text">${dateLabel}</div>
                <div class="date-separator-line"></div>
            </div>
        `;
        
        listContainer.appendChild(dateSeparator);
        
        // 分离已完成和未完成的任务
        // 如果任务有checkin_id，说明已经打卡了，即使状态是pending也应该视为已完成
        const completedTasks = tasks.filter(task => task.checkin_id || task.status === 'completed');
        const pendingTasks = tasks.filter(task => !task.checkin_id && task.status !== 'completed');
        
        // 先添加未完成的任务
        pendingTasks.forEach(task => {
            const taskCard = createTaskCard(task);
            listContainer.appendChild(taskCard);
        });
        
        // 如果有已完成的任务，创建折叠区域
        if (completedTasks.length > 0) {
            const completedSection = document.createElement('div');
            completedSection.className = 'completed-tasks-section';
            
            // 创建折叠按钮
            const toggleButton = document.createElement('button');
            toggleButton.className = 'btn btn-sm btn-outline-secondary completed-toggle-btn';
            toggleButton.innerHTML = `
                <i class="fas fa-chevron-down"></i> 
                已完成任务 (${completedTasks.length})
            `;
            toggleButton.onclick = () => toggleCompletedTasks(completedSection, toggleButton);
            
            // 创建已完成任务容器
            const completedContainer = document.createElement('div');
            completedContainer.className = 'completed-tasks-container';
            completedContainer.style.display = 'none';
            
            // 添加已完成的任务
            completedTasks.forEach(task => {
                const taskCard = createTaskCard(task, true); // true表示是已完成任务
                completedContainer.appendChild(taskCard);
            });
            
            completedSection.appendChild(toggleButton);
            completedSection.appendChild(completedContainer);
            listContainer.appendChild(completedSection);
        }
    });
}

// 创建任务卡片
function createTaskCard(task, isCompleted = false) {
    const taskCard = document.createElement('div');
    taskCard.className = 'task-card';
    
    // 判断任务状态
    // 如果任务有checkin_id，说明已经打卡了，即使状态是pending也应该显示为已完成
    let status = 'pending';
    let statusText = '待完成';
    let overdueDays = 0;
    let canMakeup = false;
    
    if (task.checkin_id || task.status === 'completed') {
        status = 'completed';
        statusText = '已完成';
        taskCard.classList.add('completed');
        // 同步更新本地任务状态
        if (task.status !== 'completed') {
            task.status = 'completed';
        }
    } else if (task.due_time && new Date(task.due_time) < new Date()) {
        status = 'overdue';
        // 计算逾期天数并判断是否可补打卡
        const dueDate = new Date(task.due_time);
        const now = new Date();
        overdueDays = Math.floor((now - dueDate) / (24 * 60 * 60 * 1000));
        canMakeup = overdueDays <= 3; // 3天内可以补打卡
        
        if (canMakeup) {
            statusText = `逾期${overdueDays}天（可补打卡）`;
        } else {
            statusText = `逾期${overdueDays}天（不可补打卡）`;
        }
        taskCard.classList.add('overdue');
        // 添加更明显的视觉提示：红色背景和边框
        taskCard.style.borderLeft = '4px solid #ef4444';
        taskCard.style.backgroundColor = 'rgba(239, 68, 68, 0.05)';
    }
    
    // 格式化截止时间
    let deadlineText = '无截止时间';
    if (task.due_time) {
        const deadline = new Date(task.due_time);
        const month = deadline.getMonth() + 1;
        const day = deadline.getDate();
        const hour = deadline.getHours();
        const minute = String(deadline.getMinutes()).padStart(2, '0');
        deadlineText = `${month}月${day}日 ${hour}:${minute}`;
    }
    
    // 如果是已完成任务，使用简化显示
    if (isCompleted) {
        taskCard.classList.add('completed-compact');
    }
    
    // 判断是否可以使用 startRecordingForAssignment（如果有 assignment id）
    const hasAssignmentId = task.id && assignments && assignments.find(a => a.id === task.id);
    const startRecordingFunction = hasAssignmentId ? 
        `startRecordingForAssignment(${task.id})` : 
        `startRecording(${task.course_id}, '${task.course_title || ''}')`;
    
    taskCard.innerHTML = `
        <div class="task-card-header">
            <div class="task-card-title">${task.course_title || '未命名任务'}</div>
            <div class="task-card-status ${status}">${statusText}</div>
        </div>
        ${!isCompleted ? `
            <div class="task-card-content">${task.description || '无描述'}</div>
            <div class="task-card-deadline">
                <i class="fas fa-clock"></i> 截止时间：${deadlineText}
            </div>
        ` : ''}
        <div class="task-card-actions">
            ${status === 'completed' ? `
                <div class="d-flex gap-2">
                    <button class="btn btn-sm btn-success" disabled>
                        <i class="fas fa-check"></i> 已完成
                    </button>
                    <button class="btn btn-sm btn-outline-primary" onclick="startPractice(${task.course_id}, '${task.course_title || ''}')">
                        <i class="fas fa-dumbbell"></i> 继续练习
                    </button>
                </div>
            ` : status === 'overdue' && canMakeup ? `
                <button class="btn btn-sm btn-warning" onclick="${startRecordingFunction}">
                    <i class="fas fa-clock"></i> 补打卡
                </button>
            ` : status === 'overdue' && !canMakeup ? `
                <button class="btn btn-sm btn-danger" disabled>
                    <i class="fas fa-ban"></i> 已逾期（不可补）
                </button>
            ` : `
                <button class="btn btn-sm btn-primary" onclick="${startRecordingFunction}">
                    <i class="fas fa-microphone"></i> 开始打卡
                </button>
            `}
        </div>
    `;
    
    return taskCard;
}

// 切换已完成任务的显示/隐藏
function toggleCompletedTasks(container, button) {
    const completedContainer = container.querySelector('.completed-tasks-container');
    const isVisible = completedContainer.style.display !== 'none';
    const icon = button.querySelector('i');
    
    if (isVisible) {
        completedContainer.style.display = 'none';
        icon.className = 'fas fa-chevron-down';
    } else {
        completedContainer.style.display = 'block';
        icon.className = 'fas fa-chevron-up';
    }
}

// 显示日期详情
async function showDayDetail(dateStr) {
    const date = new Date(dateStr + 'T00:00:00');
    const dayData = calendarTasks[dateStr] || { tasks: [], courses: [], checkins: [] };
    
    // 更新日期显示
    const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    
    document.getElementById('dayDetailDate').textContent = `${year}年${month}月${day}日`;
    document.getElementById('dayDetailWeekday').textContent = weekdays[date.getDay()];
    
    // 优先渲染打卡记录
    const hasCheckins = await loadAndRenderDayCheckins(dateStr);
    
    // 渲染任务列表（如果有打卡记录则默认折叠）
    const dayTasksList = document.getElementById('dayTasksList');
    dayTasksList.innerHTML = '';
    
    const dayTasksSection = document.getElementById('dayTasksSection');
    if (dayData.tasks.length > 0) {
        dayTasksSection.style.display = 'block';
        
        // 如果有打卡记录，默认折叠任务区域
        if (hasCheckins) {
            dayTasksSection.style.display = 'none';
            // 添加展开/折叠按钮
            addTasksToggleButton(dayData.tasks.length);
        }
        
        dayData.tasks.forEach(task => {
            const taskItem = createDayDetailItem(task, 'task', dateStr);
            dayTasksList.appendChild(taskItem);
        });
    } else {
        dayTasksSection.style.display = 'none';
    }
    
    // 显示或隐藏空状态
    const dayDetailEmpty = document.getElementById('dayDetailEmpty');
    const dayCheckinsSection = document.getElementById('dayCheckinsSection');
    
    // 检查是否有任务或打卡记录
    const hasTasks = dayData.tasks.length > 0;
    const hasCheckinsData = hasCheckins || (dayCheckinsSection && dayCheckinsSection.style.display !== 'none');
    
    if (!hasTasks && !hasCheckinsData) {
        dayDetailEmpty.style.display = 'block';
    } else {
        dayDetailEmpty.style.display = 'none';
    }
    
    // 显示模态框
    const modal = new bootstrap.Modal(document.getElementById('dayDetailModal'));
    modal.show();
}

// 添加任务折叠/展开按钮
function addTasksToggleButton(taskCount) {
    const dayTasksSection = document.getElementById('dayTasksSection');
    if (!dayTasksSection) return;
    
    // 移除已存在的按钮
    const existingToggle = dayTasksSection.querySelector('.tasks-toggle-btn');
    if (existingToggle) {
        existingToggle.remove();
    }
    
    // 创建折叠按钮
    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'btn btn-sm btn-outline-secondary tasks-toggle-btn mb-2';
    toggleBtn.innerHTML = `<i class="fas fa-chevron-down"></i> 查看任务 (${taskCount})`;
    toggleBtn.onclick = () => toggleTasksSection();
    
    // 在打卡记录区域后插入按钮
    const dayCheckinsSection = document.getElementById('dayCheckinsSection');
    if (dayCheckinsSection && dayCheckinsSection.style.display !== 'none') {
        dayCheckinsSection.insertAdjacentElement('afterend', toggleBtn);
    } else {
        // 如果没有打卡记录，在日期标题后插入
        const dayDetailDate = document.getElementById('dayDetailDate');
        if (dayDetailDate) {
            dayDetailDate.parentElement.insertAdjacentElement('afterend', toggleBtn);
        }
    }
}

// 切换任务区域显示/隐藏
function toggleTasksSection() {
    const dayTasksSection = document.getElementById('dayTasksSection');
    const toggleBtn = document.querySelector('.tasks-toggle-btn');
    
    if (!dayTasksSection || !toggleBtn) return;
    
    if (dayTasksSection.style.display === 'none') {
        dayTasksSection.style.display = 'block';
        toggleBtn.innerHTML = toggleBtn.innerHTML.replace('chevron-down', 'chevron-up').replace('查看', '隐藏');
    } else {
        dayTasksSection.style.display = 'none';
        toggleBtn.innerHTML = toggleBtn.innerHTML.replace('chevron-up', 'chevron-down').replace('隐藏', '查看');
    }
}

// 加载并渲染指定日期的打卡记录
async function loadAndRenderDayCheckins(dateStr) {
    try {
        // 使用全局checkinHistory数据，避免403错误
        const targetDate = new Date(dateStr + 'T00:00:00');
        const dayCheckins = checkinHistory.filter(checkin => {
            const checkinDate = new Date(checkin.created_at);
            return checkinDate.toDateString() === targetDate.toDateString();
        });
        
        // 渲染打卡记录
        const dayCheckinsList = document.getElementById('dayCheckinsList');
        const dayCheckinsSection = document.getElementById('dayCheckinsSection');
        
        if (!dayCheckinsList || !dayCheckinsSection) return false;
        
        dayCheckinsList.innerHTML = '';
        
        if (dayCheckins.length > 0) {
            dayCheckinsSection.style.display = 'block';
            
            dayCheckins.forEach(checkin => {
                const checkinItem = createCheckinDetailItem(checkin);
                dayCheckinsList.appendChild(checkinItem);
            });
            
            return true; // 有打卡记录
        } else {
            dayCheckinsSection.style.display = 'none';
            return false; // 没有打卡记录
        }
        
    } catch (error) {
        console.error('加载当天打卡记录失败:', error);
        // 显示友好提示
        const dayCheckinsSection = document.getElementById('dayCheckinsSection');
        if (dayCheckinsSection) {
            dayCheckinsSection.style.display = 'block';
            const dayCheckinsList = document.getElementById('dayCheckinsList');
            if (dayCheckinsList) {
                dayCheckinsList.innerHTML = `
                    <div class="text-center text-muted py-3">
                        <i class="fas fa-exclamation-triangle text-warning"></i>
                        <p class="mb-0">无法加载打卡记录，请稍后重试</p>
                    </div>
                `;
            }
        }
        return false;
    }
}

// 创建打卡记录详情项
function createCheckinDetailItem(checkin) {
    const itemDiv = document.createElement('div');
    itemDiv.className = 'day-detail-item checkin-item';
    
    // 获取课程信息
    const course = courses.find(c => c.id === checkin.course_id);
    const courseTitle = course ? course.title : '未知课程';
    
    // 格式化时间
    const checkinTime = new Date(checkin.created_at).toLocaleTimeString('zh-CN', { 
        hour: '2-digit', 
        minute: '2-digit' 
    });
    
    // 评分颜色
    let scoreClass = 'score-low';
    if (checkin.score >= 90) {
        scoreClass = 'score-high';
    } else if (checkin.score >= 70) {
        scoreClass = 'score-medium';
    }
    
    itemDiv.innerHTML = `
        <div class="day-detail-item-header">
            <h5>${courseTitle}</h5>
            <span class="checkin-score ${scoreClass}">${checkin.score}分</span>
        </div>
        <div class="checkin-time">
            <i class="fas fa-clock"></i> ${checkinTime}
        </div>
        <div class="day-detail-item-actions">
            <button class="btn btn-sm btn-primary me-2" onclick="showCheckinDetail(${checkin.id})">
                <i class="fas fa-eye"></i> 查看详情
            </button>
            <button class="btn btn-sm btn-outline-primary" onclick="startPractice(${checkin.course_id}, '${courseTitle}')">
                <i class="fas fa-dumbbell"></i> 重新练习
            </button>
        </div>
    `;
    
    return itemDiv;
}

// 创建日期详情项
function createDayDetailItem(item, type, dateStr) {
    const itemDiv = document.createElement('div');
    itemDiv.className = 'day-detail-item';
    
    // 判断状态
    let status = 'pending';
    let statusText = '待完成';
    
    if (type === 'task') {
        if (item.status === 'completed') {
            status = 'completed';
            statusText = '已完成';
            itemDiv.classList.add('completed');
        } else {
            const deadline = new Date(item.due_time);
            const today = new Date();
            if (deadline < today) {
                status = 'overdue';
                statusText = '已过期';
                itemDiv.classList.add('overdue');
            }
        }
    }
    
    // 为任务添加卡片样式类
    if (type === 'task') {
        itemDiv.classList.add('task-card');
    }
    
    // 创建内容
    const header = document.createElement('div');
    header.className = 'day-detail-item-header';
    
    const info = document.createElement('div');
    info.style.flex = '1';
    
    // 任务特殊布局
    if (type === 'task') {
        // 任务编号
        const taskNumber = document.createElement('div');
        taskNumber.className = 'task-number';
        taskNumber.textContent = item.id || 'N/A';
        
        // 任务副标题
        const taskSubtitle = document.createElement('div');
        taskSubtitle.className = 'task-subtitle';
        taskSubtitle.textContent = item.id ? item.id : '';
        
        // 截止时间
        const deadline = document.createElement('div');
        deadline.className = 'task-deadline';
        const deadlineDate = new Date(item.due_time);
        const deadlineStr = deadlineDate.toLocaleString('zh-CN', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });
        deadline.innerHTML = `<i class="fas fa-clock"></i> 截止时间: ${deadlineStr}`;
        
        info.appendChild(taskNumber);
        info.appendChild(taskSubtitle);
        info.appendChild(deadline);
    }
    
    // 任务标题
    const title = document.createElement('div');
    title.className = 'day-detail-item-title';
    title.textContent = type === 'task' ? item.course_title : item.title;
    
    // 任务描述
    const desc = document.createElement('div');
    desc.className = 'day-detail-item-desc';
    desc.textContent = item.content || item.description || '暂无描述';
    
    info.appendChild(title);
    info.appendChild(desc);
    
    const statusBadge = document.createElement('div');
    statusBadge.className = `day-detail-item-status ${status}`;
    statusBadge.textContent = statusText;
    
    header.appendChild(info);
    header.appendChild(statusBadge);
    
    itemDiv.appendChild(header);
    
    // 添加操作按钮
    if (type === 'task') {
        const actions = document.createElement('div');
        actions.className = 'day-detail-item-actions';
        
        if (item.status === 'completed') {
            // 已完成任务的操作按钮
            const viewBtn = document.createElement('button');
            viewBtn.className = 'btn btn-sm btn-outline-primary';
            viewBtn.innerHTML = '<i class="fas fa-eye"></i> 查看详情';
            viewBtn.onclick = () => {
                bootstrap.Modal.getInstance(document.getElementById('dayDetailModal')).hide();
                startRecording(item.course_id, item.course_title);
            };
            
            const completedBtn = document.createElement('button');
            completedBtn.className = 'btn btn-sm btn-success';
            completedBtn.innerHTML = '<i class="fas fa-check"></i> 已完成';
            completedBtn.disabled = true;
            
            const practiceBtn = document.createElement('button');
            practiceBtn.className = 'btn btn-sm btn-outline-primary';
            practiceBtn.innerHTML = '<i class="fas fa-chart-bar"></i> 继续练习';
            practiceBtn.onclick = () => {
                bootstrap.Modal.getInstance(document.getElementById('dayDetailModal')).hide();
                startRecording(item.course_id, item.course_title);
            };
            
            actions.appendChild(viewBtn);
            actions.appendChild(completedBtn);
            actions.appendChild(practiceBtn);
        } else {
            // 未完成任务的操作按钮
            const viewBtn = document.createElement('button');
            viewBtn.className = 'btn btn-sm btn-outline-primary';
            viewBtn.innerHTML = '<i class="fas fa-eye"></i> 查看详情';
            viewBtn.onclick = () => {
                bootstrap.Modal.getInstance(document.getElementById('dayDetailModal')).hide();
                startRecording(item.course_id, item.course_title);
            };
            
            const startBtn = document.createElement('button');
            startBtn.className = 'btn btn-sm btn-success';
            startBtn.innerHTML = '<i class="fas fa-microphone"></i> 开始打卡';
            startBtn.onclick = () => {
                bootstrap.Modal.getInstance(document.getElementById('dayDetailModal')).hide();
                startRecording(item.course_id, item.course_title);
            };
            
            actions.appendChild(viewBtn);
            actions.appendChild(startBtn);
        }
        
        itemDiv.appendChild(actions);
    } else if (type === 'course') {
        const actions = document.createElement('div');
        actions.className = 'day-detail-item-actions';
        
        const startBtn = document.createElement('button');
        startBtn.className = 'btn btn-sm btn-success';
        startBtn.innerHTML = '<i class="fas fa-microphone"></i> 开始打卡';
        startBtn.onclick = () => {
            bootstrap.Modal.getInstance(document.getElementById('dayDetailModal')).hide();
            startRecording(item.id, item.title);
        };
        
        actions.appendChild(startBtn);
        itemDiv.appendChild(actions);
    }
    
    return itemDiv;
}

// 显示打卡详情模态框
let detailRadarChart = null;
let detailAudioPlayer = null;

async function showCheckinDetail(checkinId) {
    try {
        // 获取打卡详情
        const response = await fetch(`${API_BASE_URL}/api/checkins/${checkinId}`, {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (!response.ok) {
            throw new Error('获取打卡详情失败');
        }
        
        const checkin = await response.json();
        
        // 填充课程信息
        document.getElementById('detailCourseTitle').textContent = checkin.course_title;
        const checkinDate = new Date(checkin.created_at);
        document.getElementById('detailCheckinTime').textContent = 
            checkinDate.toLocaleString('zh-CN', { 
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit'
            });
        
        // 填充评分数据
        document.getElementById('detailTotalScore').textContent = checkin.score;
        
        const scores = checkin.scores;
        document.getElementById('detailAccuracyValue').textContent = scores.accuracy;
        document.getElementById('detailAccuracyScore').style.width = scores.accuracy + '%';
        
        document.getElementById('detailFluencyValue').textContent = scores.fluency;
        document.getElementById('detailFluencyScore').style.width = scores.fluency + '%';
        
        document.getElementById('detailEmotionValue').textContent = scores.emotion;
        document.getElementById('detailEmotionScore').style.width = scores.emotion + '%';
        
        document.getElementById('detailRhythmValue').textContent = scores.rhythm;
        document.getElementById('detailRhythmScore').style.width = scores.rhythm + '%';
        
        // 填充识别文本
        document.getElementById('detailRecognizedText').textContent = checkin.recognition_text || '暂无识别结果';
        document.getElementById('detailRecognitionAccuracy').textContent = 
            checkin.recognition_confidence ? `${(checkin.recognition_confidence * 100).toFixed(1)}%` : 'N/A';
        
        // 填充AI评语
        document.getElementById('detailAiComment').textContent = checkin.ai_comment || '暂无AI评语';
        
        // 填充反馈
        document.getElementById('detailFeedback').textContent = checkin.feedback || '暂无反馈';
        
        // 创建雷达图
        createDetailRadarChart(scores);
        
        // 设置音频播放按钮
        const playBtn = document.getElementById('detailPlayAudioBtn');
        playBtn.onclick = () => playCheckinAudio(checkin.audio_file);
        
        // 显示模态框
        const modal = new bootstrap.Modal(document.getElementById('checkinDetailModal'));
        modal.show();
        
    } catch (error) {
        console.error('加载打卡详情失败:', error);
        showAlert('加载打卡详情失败', 'error');
    }
}

// 创建详情雷达图
function createDetailRadarChart(scores) {
    const canvas = document.getElementById('detailRadarChart');
    const ctx = canvas.getContext('2d');
    
    // 销毁之前的图表
    if (detailRadarChart) {
        detailRadarChart.destroy();
    }
    
    detailRadarChart = new Chart(ctx, {
        type: 'radar',
        data: {
            labels: ['发音准确度', '语速流畅度', '情感表达', '节奏韵律'],
            datasets: [{
                label: '评分',
                data: [scores.accuracy, scores.fluency, scores.emotion, scores.rhythm],
                fill: true,
                backgroundColor: 'rgba(54, 162, 235, 0.2)',
                borderColor: 'rgb(54, 162, 235)',
                pointBackgroundColor: 'rgb(54, 162, 235)',
                pointBorderColor: '#fff',
                pointHoverBackgroundColor: '#fff',
                pointHoverBorderColor: 'rgb(54, 162, 235)'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                r: {
                    beginAtZero: true,
                    max: 100,
                    ticks: {
                        stepSize: 20
                    }
                }
            },
            plugins: {
                legend: {
                    display: false
                }
            }
        }
    });
}

// 播放打卡录音
function playCheckinAudio(audioFile) {
    const playBtn = document.getElementById('detailPlayAudioBtn');
    
    if (!audioFile) {
        showAlert('没有录音文件', 'error');
        return;
    }
    
    // 如果正在播放，则暂停
    if (detailAudioPlayer && !detailAudioPlayer.paused) {
        detailAudioPlayer.pause();
        playBtn.innerHTML = '<i class="fas fa-play"></i> 播放录音';
        return;
    }
    
    // 停止之前的播放
    if (detailAudioPlayer) {
        detailAudioPlayer.pause();
        detailAudioPlayer = null;
    }
    
    // 创建新的音频播放器
    const audioUrl = `${API_BASE_URL}/api/audio/${audioFile}`;
    detailAudioPlayer = new Audio(audioUrl);
    
    // 设置请求头（需要token）
    // 注意：Audio元素不支持自定义请求头，需要在URL中传token或使用fetch + Blob
    // 这里我们使用fetch方式
    fetch(audioUrl, {
        headers: {
            'Authorization': `Bearer ${currentToken}`
        }
    })
    .then(response => response.blob())
    .then(blob => {
        const blobUrl = URL.createObjectURL(blob);
        detailAudioPlayer.src = blobUrl;
        
        // 播放开始
        detailAudioPlayer.play().then(() => {
            playBtn.innerHTML = '<i class="fas fa-pause"></i> 暂停播放';
        }).catch(error => {
            console.error('播放录音失败：', error);
            showAlert('播放录音失败', 'error');
        });
        
        // 播放结束后恢复按钮状态
        detailAudioPlayer.onended = () => {
            playBtn.innerHTML = '<i class="fas fa-play"></i> 播放录音';
            URL.revokeObjectURL(blobUrl);
        };
    })
    .catch(error => {
        console.error('加载音频失败：', error);
        showAlert('加载音频失败', 'error');
    });
}