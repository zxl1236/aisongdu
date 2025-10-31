"""
从 SQLite 迁移数据到 PostgreSQL

使用方法：
1. 确保已安装 sqlite3 和 psycopg2
2. 设置 PostgreSQL 连接字符串到环境变量 DATABASE_URL
3. 运行: python migrate_to_postgresql.py

注意事项：
- 此脚本会先创建表结构（如果不存在）
- 然后迁移所有数据
- 如果表已存在数据，会先清空再导入（谨慎使用）
"""

import os
import sqlite3
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from dotenv import load_dotenv
from datetime import datetime

# 加载环境变量
load_dotenv()

# SQLite 数据库路径（默认）
SQLITE_DB_PATH = os.getenv('SQLITE_DB_PATH', 'guoxue.db')

# PostgreSQL 连接字符串
POSTGRES_URL = os.getenv('DATABASE_URL', '')

if not POSTGRES_URL:
    print("错误: 未设置 DATABASE_URL 环境变量")
    print("请设置 PostgreSQL 连接字符串，格式: postgresql://user:password@host:port/database")
    exit(1)

if not os.path.exists(SQLITE_DB_PATH):
    print(f"错误: SQLite 数据库文件不存在: {SQLITE_DB_PATH}")
    exit(1)

print(f"从 SQLite 数据库迁移到 PostgreSQL")
print(f"源数据库: {SQLITE_DB_PATH}")
print(f"目标数据库: {POSTGRES_URL.split('@')[-1] if '@' in POSTGRES_URL else POSTGRES_URL}\n")

# 连接 SQLite 数据库
sqlite_conn = sqlite3.connect(SQLITE_DB_PATH)
sqlite_conn.row_factory = sqlite3.Row
sqlite_cursor = sqlite_conn.cursor()

# 连接 PostgreSQL 数据库
postgres_engine = create_engine(POSTGRES_URL)
postgres_session = sessionmaker(bind=postgres_engine)()

def create_tables_if_not_exist():
    """在 PostgreSQL 中创建表结构（如果不存在）"""
    print("检查并创建表结构...")
    
    with postgres_engine.connect() as conn:
        # 创建 User 表
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS "user" (
                id SERIAL PRIMARY KEY,
                username VARCHAR(80) UNIQUE NOT NULL,
                email VARCHAR(120) UNIQUE NOT NULL,
                password_hash VARCHAR(120) NOT NULL,
                role VARCHAR(20) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """))
        
        # 创建 Course 表
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS course (
                id SERIAL PRIMARY KEY,
                title VARCHAR(200) NOT NULL,
                content TEXT NOT NULL,
                main_text TEXT,
                explanation TEXT,
                audio_url VARCHAR(500),
                teacher_id INTEGER NOT NULL REFERENCES "user"(id),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                is_active BOOLEAN DEFAULT TRUE
            )
        """))
        
        # 创建 Checkin 表
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS checkin (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES "user"(id),
                course_id INTEGER NOT NULL REFERENCES course(id),
                audio_file VARCHAR(500),
                score REAL,
                feedback TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                pronunciation_score REAL,
                fluency_score REAL,
                completeness_score REAL,
                accuracy_score REAL,
                emotion_score REAL,
                rhythm_score REAL,
                recognition_text TEXT,
                recognition_confidence REAL,
                ai_comment TEXT
            )
        """))
        
        # 创建 CourseAssignment 表
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS course_assignment (
                id SERIAL PRIMARY KEY,
                course_id INTEGER NOT NULL REFERENCES course(id),
                student_id INTEGER NOT NULL REFERENCES "user"(id),
                teacher_id INTEGER NOT NULL REFERENCES "user"(id),
                title VARCHAR(200) NOT NULL,
                description TEXT,
                assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                start_time TIMESTAMP,
                due_time TIMESTAMP,
                status VARCHAR(20) DEFAULT 'pending',
                completed_at TIMESTAMP,
                checkin_id INTEGER REFERENCES checkin(id),
                is_makeup BOOLEAN DEFAULT FALSE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """))
        
        # 创建 Achievement 表
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS achievement (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES "user"(id),
                achievement_key VARCHAR(50) NOT NULL,
                unlocked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(user_id, achievement_key)
            )
        """))
        
        conn.commit()
    
    print("表结构创建完成\n")

def migrate_table(table_name, columns, order_by='id'):
    """迁移单个表的数据"""
    print(f"迁移表: {table_name}")
    
    # 从 SQLite 读取数据
    sqlite_cursor.execute(f"SELECT * FROM {table_name} ORDER BY {order_by}")
    rows = sqlite_cursor.fetchall()
    
    if not rows:
        print(f"  - 表 {table_name} 为空，跳过\n")
        return
    
    print(f"  - 找到 {len(rows)} 条记录")
    
    # 清空 PostgreSQL 表（如果存在数据）
    with postgres_engine.connect() as conn:
        conn.execute(text(f'TRUNCATE TABLE {table_name} RESTART IDENTITY CASCADE'))
        conn.commit()
    
    # 构建插入语句（使用 PostgreSQL 的占位符）
    col_names = [col[0] for col in sqlite_cursor.description]
    col_placeholders = ', '.join([f':{col}' for col in col_names])
    col_names_str = ', '.join([f'"{col}"' if col == 'user' else col for col in col_names])
    
    insert_sql = f'INSERT INTO {table_name} ({col_names_str}) VALUES ({col_placeholders})'
    
    # 插入数据
    with postgres_engine.connect() as conn:
        for row in rows:
            # 转换数据格式并构建参数字典
            params = {}
            for i, col_name in enumerate(col_names):
                value = row[i]
                
                # 处理 None
                if value is None:
                    params[col_name] = None
                # 处理布尔值（SQLite 存储为 0/1，PostgreSQL 需要 True/False）
                elif isinstance(value, int) and col_name in ['is_active', 'is_makeup']:
                    params[col_name] = bool(value)
                # 处理日期时间（确保格式正确）
                elif isinstance(value, str) and ('_at' in col_name or '_time' in col_name):
                    try:
                        # 尝试解析日期时间字符串
                        dt = datetime.fromisoformat(value.replace('Z', '+00:00'))
                        params[col_name] = dt
                    except:
                        params[col_name] = value
                else:
                    params[col_name] = value
            
            conn.execute(text(insert_sql), params)
        
        conn.commit()
    
    print(f"  - 成功迁移 {len(rows)} 条记录\n")

def main():
    """主函数"""
    try:
        # 创建表结构
        create_tables_if_not_exist()
        
        # 迁移数据（按依赖顺序）
        print("开始迁移数据...\n")
        
        # 1. User 表（最先，其他表依赖它）
        migrate_table('user', None)
        
        # 2. Course 表（依赖 User）
        migrate_table('course', None)
        
        # 3. Checkin 表（依赖 User 和 Course）
        migrate_table('checkin', None)
        
        # 4. CourseAssignment 表（依赖 User 和 Course）
        migrate_table('course_assignment', None)
        
        # 5. Achievement 表（依赖 User）
        migrate_table('achievement', None)
        
        print("=" * 50)
        print("数据迁移完成！")
        print("=" * 50)
        
        # 验证迁移结果
        print("\n验证迁移结果...")
        with postgres_engine.connect() as conn:
            for table in ['user', 'course', 'checkin', 'course_assignment', 'achievement']:
                result = conn.execute(text(f'SELECT COUNT(*) FROM {table}'))
                count = result.scalar()
                print(f"  - {table}: {count} 条记录")
        
    except Exception as e:
        print(f"\n错误: {e}")
        import traceback
        traceback.print_exc()
        exit(1)
    finally:
        sqlite_conn.close()
        postgres_session.close()

if __name__ == '__main__':
    main()

