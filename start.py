#!/usr/bin/env python3
"""
国学诵读打卡系统启动脚本
"""

import os
import sys
import subprocess
import time
import webbrowser
from pathlib import Path

def check_dependencies():
    """检查依赖是否安装"""
    print("🔍 检查依赖...")
    try:
        import flask
        import flask_sqlalchemy
        import flask_cors
        import flask_jwt_extended
        print("✅ 核心依赖已安装")
        return True
    except ImportError as e:
        print(f"❌ 缺少依赖: {e}")
        print("请运行: pip install -r requirements.txt")
        return False

def create_directories():
    """创建必要的目录"""
    print("📁 创建目录...")
    directories = ['uploads', 'static']
    for directory in directories:
        Path(directory).mkdir(exist_ok=True)
        print(f"✅ 创建目录: {directory}")

def setup_environment():
    """设置环境变量"""
    print("⚙️ 设置环境变量...")
    if not os.path.exists('.env'):
        print("📝 创建环境配置文件...")
        with open('.env', 'w', encoding='utf-8') as f:
            f.write("""# 数据库配置
DATABASE_URL=sqlite:///guoxue.db

# JWT配置
SECRET_KEY=your-secret-key-here-$(date +%s)
JWT_SECRET_KEY=jwt-secret-string-$(date +%s)

# AI语音服务配置（可选）
# Azure语音服务
# AZURE_SPEECH_KEY=your-azure-speech-key
# AZURE_SPEECH_REGION=your-azure-region

# 百度语音服务
# BAIDU_APP_ID=your-baidu-app-id
# BAIDU_API_KEY=your-baidu-api-key
# BAIDU_SECRET_KEY=your-baidu-secret-key
""")
        print("✅ 环境配置文件已创建")
    else:
        print("✅ 环境配置文件已存在")

def start_server():
    """启动服务器"""
    print("🚀 启动服务器...")
    print("📍 服务器地址: http://localhost:5000")
    print("👨‍🎓 学生端: http://localhost:5000/static/index.html")
    print("👨‍🏫 教师端: http://localhost:5000/static/teacher.html")
    print("\n按 Ctrl+C 停止服务器")
    print("-" * 50)
    
    try:
        # 启动Flask应用
        os.system("python app.py")
    except KeyboardInterrupt:
        print("\n👋 服务器已停止")

def open_browser():
    """打开浏览器"""
    print("🌐 打开浏览器...")
    time.sleep(2)  # 等待服务器启动
    
    try:
        webbrowser.open("http://localhost:5000/static/index.html")
        print("✅ 浏览器已打开")
    except Exception as e:
        print(f"⚠️ 无法自动打开浏览器: {e}")
        print("请手动访问: http://localhost:5000/static/index.html")

def main():
    """主函数"""
    print("🎓 国学诵读同步打卡工具")
    print("=" * 50)
    
    # 检查依赖
    if not check_dependencies():
        sys.exit(1)
    
    # 创建目录
    create_directories()
    
    # 设置环境
    setup_environment()
    
    # 启动服务器
    start_server()

if __name__ == "__main__":
    main()
