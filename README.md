# 🎓 国学诵读智能打卡系统

一款基于Flask的Web应用，专为学校国学教育设计，提供学生打卡、教师管理、课程学习、AI评分等功能。

[![Python](https://img.shields.io/badge/Python-3.8+-blue.svg)](https://www.python.org/)
[![Flask](https://img.shields.io/badge/Flask-2.3+-green.svg)](https://flask.palletsprojects.com/)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

## ✨ 核心功能

### 学生端
- 📚 **课程学习** - 查看教师发布的诵读课程
- 🎤 **智能打卡** - 录音诵读，AI自动评分
- 🏆 **成就系统** - 勋章点亮，激励学习
- 📅 **学习日历** - 可视化学习进度

### 教师端
- 👥 **学生管理** - 批量创建、编辑学生
- 📖 **课程管理** - 灵活的课程设置
- 📊 **数据统计** - 学生打卡情况分析
- 🎵 **音频播放** - 在线播放学生录音

### AI评分系统
- 🎯 **发音准确度** - 评估发音准确性
- 🗣️ **流利度分析** - 分析语速和节奏
- 📖 **完整性检查** - 检查内容完整性
- 💬 **智能反馈** - 生成个性化学习建议

## 🚀 快速开始

### 环境要求
- Python 3.8+
- 现代浏览器（支持Web Audio API）

### 安装步骤
```bash
# 1. 安装依赖
pip install -r requirements.txt

# 2. 启动应用
python app.py
```

### 访问地址
- **学生端**：http://127.0.0.1:5000/
- **教师端**：http://127.0.0.1:5000/static/teacher.html

### 测试账号
- **教师**：`teacher` / `teacher123`
- **学生**：`student` / `student123`

## 📖 详细文档

> 📄 **完整项目说明**：查看 [项目完整说明.md](项目完整说明.md) 获取详细的技术文档、功能说明、部署指南等。

### 快速链接
- 🚀 **快速开始** - 5分钟上手指南
- 🏗️ **技术架构** - 完整的技术栈说明
- 🎯 **功能特色** - 详细的功能介绍
- 🔧 **部署指南** - 生产环境部署说明
- 🐛 **问题修复** - 已知问题及解决方案

## 🚀 Render 平台部署

本系统已配置支持 Render 平台部署，使用 PostgreSQL 数据库和 Cloudinary 对象存储。

### 部署前准备

1. **Cloudinary 账号配置**
   - 注册 [Cloudinary](https://cloudinary.com/) 账号
   - 在 Dashboard 获取 `CLOUDINARY_URL` 或分别获取 `CLOUDINARY_CLOUD_NAME`、`CLOUDINARY_API_KEY`、`CLOUDINARY_API_SECRET`

2. **腾讯云语音识别配置**
   - 在 [腾讯云控制台](https://console.cloud.tencent.com/cam/capi) 获取密钥
   - 获取 `TENCENT_SECRET_ID` 和 `TENCENT_SECRET_KEY`

### 部署步骤

#### 方法一：使用 render.yaml（推荐）

1. **连接到 GitHub 仓库**
   - 登录 [Render](https://render.com/)
   - 点击 "New" → "Blueprint"
   - 连接你的 GitHub 仓库

2. **自动部署**
   - Render 会自动检测 `render.yaml` 文件
   - 自动创建 Web 服务和 PostgreSQL 数据库
   - 自动配置环境变量（部分）

3. **配置环境变量**
   - 进入 Web 服务设置页面
   - 在 "Environment" 标签页添加以下环境变量：
     ```
     CLOUDINARY_URL=cloudinary://your_api_key:your_api_secret@your_cloud_name
     TENCENT_SECRET_ID=your_tencent_secret_id
     TENCENT_SECRET_KEY=your_tencent_secret_key
     TENCENT_REGION=ap-beijing
     ```
   - 参考 `env.render.template` 文件获取完整的环境变量列表

4. **迁移数据库**
   - 如果本地有 SQLite 数据库，需要迁移到 PostgreSQL
   - 设置环境变量 `DATABASE_URL` 为 Render 提供的 PostgreSQL 连接字符串
   - 设置环境变量 `SQLITE_DB_PATH` 为本地 SQLite 数据库路径（如果需要）
   - 运行迁移脚本：
     ```bash
     python migrate_to_postgresql.py
     ```

#### 方法二：手动创建服务

1. **创建 PostgreSQL 数据库**
   - 在 Render 控制台点击 "New" → "PostgreSQL"
   - 选择免费计划
   - 记录数据库连接字符串（`DATABASE_URL`）

2. **创建 Web 服务**
   - 点击 "New" → "Web Service"
   - 连接 GitHub 仓库
   - 设置以下配置：
     - **Environment**: Python 3
     - **Build Command**: `pip install -r requirements.txt`
     - **Start Command**: `gunicorn -w 4 -b 0.0.0.0:$PORT app:app`
     - **Environment Variables**: 参考 `env.render.template` 文件

3. **配置环境变量**
   - 在 Web 服务设置中添加所有必需的环境变量
   - 确保 `DATABASE_URL` 指向创建的 PostgreSQL 数据库

4. **迁移数据库**
   - 按照方法一的步骤 4 执行数据库迁移

### 数据库迁移

如果需要从本地 SQLite 迁移到 PostgreSQL：

```bash
# 1. 设置环境变量
export DATABASE_URL=postgresql://user:password@host:port/database
export SQLITE_DB_PATH=guoxue.db  # 本地 SQLite 数据库路径

# 2. 运行迁移脚本
python migrate_to_postgresql.py
```

迁移脚本会：
- 自动创建 PostgreSQL 表结构（如果不存在）
- 按依赖顺序迁移所有数据（User → Course → Checkin → CourseAssignment → Achievement）
- 验证迁移结果并显示记录数

### 环境变量说明

所有环境变量说明请参考 `env.render.template` 文件。

**必需的环境变量：**
- `DATABASE_URL` - PostgreSQL 连接字符串（由 Render 自动生成）
- `SECRET_KEY` - Flask 密钥（由 Render 自动生成）
- `JWT_SECRET_KEY` - JWT 密钥（由 Render 自动生成）
- `CLOUDINARY_URL` - Cloudinary 连接字符串（手动配置）
- `TENCENT_SECRET_ID` - 腾讯云 Secret ID（手动配置）
- `TENCENT_SECRET_KEY` - 腾讯云 Secret Key（手动配置）

### 部署后验证

1. **检查服务状态**
   - 在 Render 控制台查看服务日志
   - 确认服务已成功启动

2. **测试功能**
   - 访问 Web 服务 URL
   - 测试用户注册/登录
   - 测试音频上传功能（验证 Cloudinary 集成）
   - 测试打卡功能（验证数据库连接）

3. **查看日志**
   - 在 Render 控制台查看实时日志
   - 如有错误，检查环境变量配置是否正确

### 常见问题

**Q: 服务启动失败？**
- 检查环境变量是否完整配置
- 查看日志中的错误信息
- 确认 `requirements.txt` 中的所有依赖都已安装

**Q: 音频文件上传失败？**
- 检查 Cloudinary 配置是否正确
- 验证 `CLOUDINARY_URL` 环境变量格式
- 查看 Cloudinary 控制台的日志

**Q: 数据库连接失败？**
- 确认 `DATABASE_URL` 环境变量正确
- 检查 PostgreSQL 数据库是否已创建
- 验证数据库网络访问权限

### 相关文件

- `render.yaml` - Render 平台配置文件
- `env.render.template` - 环境变量配置模板
- `migrate_to_postgresql.py` - 数据库迁移脚本
- `storage.py` - Cloudinary 云存储集成模块

## 技术栈

### 后端
- **Flask 2.3.3** - Web框架
- **SQLAlchemy** - ORM数据库操作
- **SQLite/PostgreSQL** - 数据库（支持生产环境迁移）
- **JWT** - 身份认证
- **Gunicorn** - WSGI 服务器（生产环境）
- **Cloudinary** - 对象存储（云存储集成）

### 前端
- **HTML5/CSS3** - 页面结构
- **JavaScript** - 交互逻辑
- **Bootstrap 5** - UI框架
- **Chart.js** - 图表展示

## 许可证

MIT License

---

**🎓 让传统文化学习更智能、更有趣！**
