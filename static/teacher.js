// 全局变量
let currentUser = null;
let currentToken = null;
let courses = [];
let students = [];
let checkins = [];
let assignments = [];
let charts = {};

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
        
        // 检查用户角色
        if (currentUser.role !== 'teacher') {
            alert('请使用教师账号登录');
            window.location.href = '/';
            return;
        }
        
        showAppPage();
        loadDashboardData();
    } else {
        showLoginPage();
    }
    
    // 绑定事件
    bindEvents();
}

// 绑定事件
function bindEvents() {
    // 登录表单
    document.getElementById('loginForm').addEventListener('submit', handleLogin);
    
    // 侧边栏导航
    document.querySelectorAll('.nav-link').forEach(link => {
        link.addEventListener('click', function(e) {
            e.preventDefault();
            const page = this.dataset.page;
            showPage(page);
        });
    });
    
    // 搜索功能
    document.getElementById('courseSearch')?.addEventListener('input', filterCourses);
    document.getElementById('studentSearch')?.addEventListener('input', filterStudents);
    document.getElementById('checkinSearch')?.addEventListener('input', filterCheckins);
    document.getElementById('assignmentSearch')?.addEventListener('input', filterAssignments);
    
    // 筛选功能
    document.getElementById('courseFilter')?.addEventListener('change', filterCourses);
    document.getElementById('studentFilter')?.addEventListener('change', filterStudents);
    document.getElementById('checkinDateFilter')?.addEventListener('change', filterCheckins);
    document.getElementById('checkinScoreFilter')?.addEventListener('change', filterCheckins);
}

// 显示登录页面
function showLoginPage() {
    hideAllPages();
    document.getElementById('loginPage').classList.add('active');
}

// 显示主应用页面
function showAppPage() {
    hideAllPages();
    document.getElementById('appPage').classList.add('active');
    updateUserInfo();
}

// 隐藏所有页面
function hideAllPages() {
    document.querySelectorAll('.page').forEach(page => {
        page.classList.remove('active');
    });
}

// 显示指定页面
function showPage(pageName) {
    // 更新侧边栏激活状态
    document.querySelectorAll('.nav-link').forEach(link => {
        link.classList.remove('active');
    });
    document.querySelector(`[data-page="${pageName}"]`).classList.add('active');
    
    // 隐藏所有页面
    document.querySelectorAll('#dashboardPage, #coursesPage, #studentsPage, #assignmentsPage, #checkinsPage, #analyticsPage, #settingsPage').forEach(page => {
        page.classList.remove('active');
    });
    
    // 显示目标页面
    document.getElementById(`${pageName}Page`).classList.add('active');
    
    // 更新页面标题和操作按钮
    updatePageHeader(pageName);
    
    // 加载页面数据
    loadPageData(pageName);
}

// 更新页面标题和操作按钮
function updatePageHeader(pageName) {
    const titles = {
        dashboard: '仪表盘',
        courses: '课程管理',
        students: '学生管理',
        assignments: '课程安排',
        checkins: '打卡记录',
        analytics: '数据分析',
        settings: '系统设置'
    };
    
    document.getElementById('pageTitle').textContent = titles[pageName] || '管理后台';
    
    // 更新操作按钮
    const navbarActions = document.getElementById('navbarActions');
    navbarActions.innerHTML = '';
    
    switch(pageName) {
        case 'courses':
            navbarActions.innerHTML = `
                <button class="btn btn-success btn-sm" onclick="showAddCourseModal()">
                    <i class="fas fa-plus"></i> 新建课程
                </button>
            `;
            break;
        case 'students':
            navbarActions.innerHTML = `
                <button class="btn btn-outline-primary btn-sm" onclick="exportStudentData()">
                    <i class="fas fa-download"></i> 导出数据
                </button>
            `;
            break;
        case 'checkins':
            navbarActions.innerHTML = `
                <button class="btn btn-outline-primary btn-sm" onclick="exportCheckinData()">
                    <i class="fas fa-download"></i> 导出记录
                </button>
            `;
            break;
    }
}

// 处理登录
async function handleLogin(e) {
    e.preventDefault();
    
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    
    try {
        const response = await fetch('/api/auth/login', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ username, password, role: 'teacher' })
        });
        
        const data = await response.json();
        
        if (response.ok) {
            currentToken = data.access_token;
            currentUser = { username, role: 'teacher' };
            
            localStorage.setItem('token', currentToken);
            localStorage.setItem('user', JSON.stringify(currentUser));
            
            showAppPage();
            loadDashboardData();
        } else {
            alert('登录失败：' + data.message);
        }
    } catch (error) {
        console.error('登录错误：', error);
        alert('登录失败，请检查网络连接');
    }
}

// 更新用户信息
function updateUserInfo() {
    if (currentUser) {
        document.getElementById('userName').textContent = currentUser.username;
        document.getElementById('userAvatar').textContent = currentUser.username.charAt(0).toUpperCase();
    }
}

// 加载页面数据
async function loadPageData(pageName) {
    switch(pageName) {
        case 'dashboard':
            await loadDashboardData();
            break;
        case 'courses':
            await loadCourses();
            break;
        case 'students':
            await loadStudents();
            break;
        case 'assignments':
            await loadAssignments();
            break;
        case 'checkins':
            await loadCheckins();
            break;
        case 'analytics':
            await loadAnalytics();
            break;
    }
}

// 加载仪表盘数据
async function loadDashboardData() {
    try {
        // 加载统计数据
        const statsResponse = await fetch('/api/admin/stats', {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (statsResponse.ok) {
            const stats = await statsResponse.json();
            updateDashboardStats(stats);
        }
        
        // 加载最近活动
        await loadRecentActivities();
        
        // 加载图表数据
        await loadDashboardCharts();
        
    } catch (error) {
        console.error('加载仪表盘数据错误：', error);
    }
}

// 更新仪表盘统计
function updateDashboardStats(stats) {
    document.getElementById('totalStudents').textContent = stats.total_students || 0;
    document.getElementById('totalCheckins').textContent = stats.today_checkins || 0;
    document.getElementById('averageScore').textContent = Math.round(stats.average_score || 0);
    document.getElementById('totalCourses').textContent = stats.total_courses || 0;
}

// 加载最近活动
async function loadRecentActivities() {
    try {
        const response = await fetch('/api/admin/recent-activities', {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (response.ok) {
            const activities = await response.json();
            renderRecentActivities(activities);
        }
    } catch (error) {
        console.error('加载最近活动错误：', error);
    }
}

// 渲染最近活动
function renderRecentActivities(activities) {
    const tbody = document.getElementById('recentActivities');
    tbody.innerHTML = '';
    
    if (activities.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="text-center text-muted py-4">
                    <i class="fas fa-inbox fa-2x mb-2"></i>
                    <p>暂无活动记录</p>
                </td>
            </tr>
        `;
        return;
    }
    
    activities.forEach(activity => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td>${formatDateTime(activity.created_at)}</td>
            <td>${activity.student_name}</td>
            <td>${activity.course_title}</td>
            <td><span class="badge bg-success">${activity.score} 分</span></td>
            <td><span class="status-badge active">已完成</span></td>
        `;
        tbody.appendChild(row);
    });
}

// 加载仪表盘图表
async function loadDashboardCharts() {
    try {
        // 打卡趋势图
        const trendResponse = await fetch('/api/admin/charts/checkin-trend', {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (trendResponse.ok) {
            const trendData = await trendResponse.json();
            renderCheckinTrendChart(trendData);
        }
        
        // 课程分布图
        const distributionResponse = await fetch('/api/admin/charts/course-distribution', {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (distributionResponse.ok) {
            const distributionData = await distributionResponse.json();
            renderCourseDistributionChart(distributionData);
        }
        
    } catch (error) {
        console.error('加载图表数据错误：', error);
    }
}

// 渲染打卡趋势图
function renderCheckinTrendChart(data) {
    const ctx = document.getElementById('checkinTrendChart').getContext('2d');
    
    if (charts.checkinTrend) {
        charts.checkinTrend.destroy();
    }
    
    charts.checkinTrend = new Chart(ctx, {
        type: 'line',
        data: {
            labels: data.labels,
            datasets: [{
                label: '打卡次数',
                data: data.values,
                borderColor: '#1e40af',
                backgroundColor: 'rgba(30, 64, 175, 0.1)',
                tension: 0.4,
                fill: true
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                }
            },
            scales: {
                y: {
                    beginAtZero: true
                }
            }
        }
    });
}

// 渲染课程分布图
function renderCourseDistributionChart(data) {
    const ctx = document.getElementById('courseDistributionChart').getContext('2d');
    
    if (charts.courseDistribution) {
        charts.courseDistribution.destroy();
    }
    
    charts.courseDistribution = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: data.labels,
            datasets: [{
                data: data.values,
                backgroundColor: [
                    '#1e40af',
                    '#059669',
                    '#d97706',
                    '#dc2626',
                    '#0891b2'
                ]
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom'
                }
            }
        }
    });
}

// 加载课程数据
async function loadCourses() {
    try {
        const response = await fetch('/api/courses', {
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
    const tbody = document.getElementById('coursesTable');
    tbody.innerHTML = '';
    
    if (courses.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="text-center text-muted py-4">
                    <i class="fas fa-book fa-2x mb-2"></i>
                    <p>暂无课程</p>
                </td>
            </tr>
        `;
        return;
    }
    
    courses.forEach(course => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td>
                <input type="checkbox" class="course-checkbox" value="${course.id}">
            </td>
            <td>${course.title}</td>
            <td>${course.content.substring(0, 50)}${course.content.length > 50 ? '...' : ''}</td>
            <td>${formatDate(course.created_at)}</td>
            <td>
                <span class="status-badge ${course.active ? 'active' : 'inactive'}">
                    ${course.active ? '启用' : '禁用'}
                </span>
            </td>
            <td>
                <div class="action-buttons">
                    <button class="btn-icon edit" onclick="editCourse(${course.id})" title="编辑">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn-icon delete" onclick="deleteCourse(${course.id})" title="删除">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(row);
    });
    
    // 绑定复选框事件
    bindCheckboxEvents('courses');
}

// 筛选课程
function filterCourses() {
    const searchTerm = document.getElementById('courseSearch').value.toLowerCase();
    const statusFilter = document.getElementById('courseFilter').value;
    
    const filteredCourses = courses.filter(course => {
        const matchesSearch = course.title.toLowerCase().includes(searchTerm) ||
                            course.content.toLowerCase().includes(searchTerm);
        const matchesStatus = !statusFilter || 
                            (statusFilter === 'active' && course.active) ||
                            (statusFilter === 'inactive' && !course.active);
        
        return matchesSearch && matchesStatus;
    });
    
    renderFilteredCourses(filteredCourses);
}

// 渲染筛选后的课程
function renderFilteredCourses(filteredCourses) {
    const tbody = document.getElementById('coursesTable');
    tbody.innerHTML = '';
    
    filteredCourses.forEach(course => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td>
                <input type="checkbox" class="course-checkbox" value="${course.id}">
            </td>
            <td>${course.title}</td>
            <td>${course.content.substring(0, 50)}${course.content.length > 50 ? '...' : ''}</td>
            <td>${formatDate(course.created_at)}</td>
            <td>
                <span class="status-badge ${course.active ? 'active' : 'inactive'}">
                    ${course.active ? '启用' : '禁用'}
                </span>
            </td>
            <td>
                <div class="action-buttons">
                    <button class="btn-icon edit" onclick="editCourse(${course.id})" title="编辑">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn-icon delete" onclick="deleteCourse(${course.id})" title="删除">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(row);
    });
}

// 显示添加课程模态框
function showAddCourseModal() {
    document.getElementById('courseModalTitle').textContent = '新建课程';
    document.getElementById('courseForm').reset();
    document.getElementById('courseId').value = '';
    document.getElementById('courseActive').checked = true;
    
    const modal = new bootstrap.Modal(document.getElementById('courseModal'));
    modal.show();
}

// 编辑课程
function editCourse(courseId) {
    const course = courses.find(c => c.id === courseId);
    if (!course) return;
    
    document.getElementById('courseModalTitle').textContent = '编辑课程';
    document.getElementById('courseId').value = course.id;
    document.getElementById('courseTitle').value = course.title;
    document.getElementById('courseContent').value = course.content;
    document.getElementById('courseAudio').value = course.audio_url || '';
    document.getElementById('courseActive').checked = course.active;
    
    const modal = new bootstrap.Modal(document.getElementById('courseModal'));
    modal.show();
}

// 保存课程
async function saveCourse() {
    const courseId = document.getElementById('courseId').value;
    const title = document.getElementById('courseTitle').value;
    const content = document.getElementById('courseContent').value;
    const audioUrl = document.getElementById('courseAudio').value;
    const active = document.getElementById('courseActive').checked;
    
    if (!title || !content) {
        alert('请填写完整的课程信息');
        return;
    }
    
    try {
        const url = courseId ? `/api/courses/${courseId}` : '/api/courses';
        const method = courseId ? 'PUT' : 'POST';
        
        const response = await fetch(url, {
            method: method,
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${currentToken}`
            },
            body: JSON.stringify({
                title,
                content,
                audio_url: audioUrl,
                active
            })
        });
        
        if (response.ok) {
            alert(courseId ? '课程更新成功' : '课程创建成功');
            
            // 关闭模态框
            const modal = bootstrap.Modal.getInstance(document.getElementById('courseModal'));
            modal.hide();
            
            // 重新加载课程列表
            await loadCourses();
            
        } else {
            const data = await response.json();
            alert('保存失败：' + data.message);
        }
        
    } catch (error) {
        console.error('保存课程错误：', error);
        alert('保存失败，请重试');
    }
}

// 删除课程
async function deleteCourse(courseId) {
    if (!confirm('确定要删除这个课程吗？此操作不可恢复。')) {
        return;
    }
    
    try {
        const response = await fetch(`/api/courses/${courseId}`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (response.ok) {
            alert('课程删除成功');
            await loadCourses();
        } else {
            const data = await response.json();
            alert('删除失败：' + data.message);
        }
        
    } catch (error) {
        console.error('删除课程错误：', error);
        alert('删除失败，请重试');
    }
}

// 加载学生数据
async function loadStudents() {
    try {
        const response = await fetch('/api/admin/students', {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (response.ok) {
            students = await response.json();
            renderStudents();
        }
    } catch (error) {
        console.error('加载学生数据错误：', error);
    }
}

// 渲染学生列表
function renderStudents() {
    const tbody = document.getElementById('studentsTable');
    tbody.innerHTML = '';
    
    if (students.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center text-muted py-4">
                    <i class="fas fa-users fa-2x mb-2"></i>
                    <p>暂无学生</p>
                </td>
            </tr>
        `;
        return;
    }
    
    students.forEach(student => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td>${student.username}</td>
            <td>${student.email || '-'}</td>
            <td>${formatDate(student.created_at)}</td>
            <td>${student.total_checkins || 0}</td>
            <td>${student.avg_score || 0}</td>
            <td>${student.consecutive_days || 0}</td>
            <td>
                <span class="status-badge ${student.status === 'active' ? 'active' : 'inactive'}">
                    ${student.status === 'active' ? '活跃' : '不活跃'}
                </span>
            </td>
            <td>
                <div class="action-buttons">
                    <button class="btn-icon edit" onclick="viewStudentDetail(${student.id})" title="查看详情">
                        <i class="fas fa-eye"></i>
                    </button>
                    <button class="btn-icon delete" onclick="deleteStudent(${student.id}, '${student.username}')" title="删除">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(row);
    });
}

// 筛选学生
function filterStudents() {
    const searchTerm = document.getElementById('studentSearch').value.toLowerCase();
    const statusFilter = document.getElementById('studentFilter').value;
    
    const filteredStudents = students.filter(student => {
        const matchesSearch = student.username.toLowerCase().includes(searchTerm) ||
                            student.email.toLowerCase().includes(searchTerm);
        const matchesStatus = !statusFilter || 
                            (statusFilter === 'active' && student.active) ||
                            (statusFilter === 'inactive' && !student.active);
        
        return matchesSearch && matchesStatus;
    });
    
    renderFilteredStudents(filteredStudents);
}

// 渲染筛选后的学生
function renderFilteredStudents(filteredStudents) {
    const tbody = document.getElementById('studentsTable');
    tbody.innerHTML = '';
    
    filteredStudents.forEach(student => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td>${student.username}</td>
            <td>${student.email}</td>
            <td>${formatDate(student.created_at)}</td>
            <td>${student.total_checkins || 0}</td>
            <td>${Math.round(student.average_score || 0)}</td>
            <td>${student.consecutive_days || 0}</td>
            <td>
                <span class="status-badge ${student.active ? 'active' : 'inactive'}">
                    ${student.active ? '活跃' : '不活跃'}
                </span>
            </td>
            <td>
                <div class="action-buttons">
                    <button class="btn-icon edit" onclick="viewStudentDetail(${student.id})" title="查看详情">
                        <i class="fas fa-eye"></i>
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(row);
    });
}

// 查看学生详情
function viewStudentDetail(studentId) {
    const student = students.find(s => s.id === studentId);
    if (student) {
        alert(`学生详情：\n\n姓名：${student.username}\n邮箱：${student.email}\n总打卡：${student.total_checkins || 0}\n平均分：${Math.round(student.average_score || 0)}\n连续天数：${student.consecutive_days || 0}`);
    }
}

// 加载打卡记录
async function loadCheckins() {
    try {
        const response = await fetch('/api/admin/checkins', {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (response.ok) {
            checkins = await response.json();
            renderCheckins();
        }
    } catch (error) {
        console.error('加载打卡记录错误：', error);
    }
}

// 渲染打卡记录
function renderCheckins() {
    const tbody = document.getElementById('checkinsTable');
    tbody.innerHTML = '';
    
    if (checkins.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="text-center text-muted py-4">
                    <i class="fas fa-calendar-check fa-2x mb-2"></i>
                    <p>暂无打卡记录</p>
                </td>
            </tr>
        `;
        return;
    }
    
    checkins.forEach(checkin => {
        const row = document.createElement('tr');
        const hasAudio = checkin.audio_file && checkin.audio_file.length > 0;
        const audioStatus = hasAudio 
            ? '<span class="badge bg-success"><i class="fas fa-check-circle"></i> 已上传</span>' 
            : '<span class="badge bg-secondary"><i class="fas fa-times-circle"></i> 无音频</span>';
        
        row.innerHTML = `
            <td>${formatDateTime(checkin.created_at)}</td>
            <td>${checkin.student_name}</td>
            <td>${checkin.course_title}</td>
            <td><span class="badge bg-success">${checkin.score} 分</span></td>
            <td>${audioStatus}</td>
            <td>
                <div class="action-buttons">
                    ${hasAudio ? `
                        <button class="btn-icon edit" onclick='showAudioPlayer(${JSON.stringify(checkin)})' title="播放录音">
                            <i class="fas fa-play"></i>
                        </button>
                    ` : `
                        <button class="btn-icon edit" disabled title="无音频文件">
                            <i class="fas fa-volume-mute"></i>
                        </button>
                    `}
                </div>
            </td>
        `;
        tbody.appendChild(row);
    });
}

// 筛选打卡记录
function filterCheckins() {
    const searchTerm = document.getElementById('checkinSearch').value.toLowerCase();
    const dateFilter = document.getElementById('checkinDateFilter').value;
    const scoreFilter = document.getElementById('checkinScoreFilter').value;
    
    const filteredCheckins = checkins.filter(checkin => {
        const matchesSearch = checkin.student_name.toLowerCase().includes(searchTerm) ||
                            checkin.course_title.toLowerCase().includes(searchTerm);
        
        const checkinDate = new Date(checkin.created_at);
        const now = new Date();
        let matchesDate = true;
        
        if (dateFilter === 'today') {
            matchesDate = checkinDate.toDateString() === now.toDateString();
        } else if (dateFilter === 'week') {
            const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            matchesDate = checkinDate >= weekAgo;
        } else if (dateFilter === 'month') {
            const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
            matchesDate = checkinDate >= monthAgo;
        }
        
        let matchesScore = true;
        if (scoreFilter === 'high') {
            matchesScore = checkin.score >= 80;
        } else if (scoreFilter === 'medium') {
            matchesScore = checkin.score >= 60 && checkin.score < 80;
        } else if (scoreFilter === 'low') {
            matchesScore = checkin.score < 60;
        }
        
        return matchesSearch && matchesDate && matchesScore;
    });
    
    renderFilteredCheckins(filteredCheckins);
}

// 渲染筛选后的打卡记录
function renderFilteredCheckins(filteredCheckins) {
    const tbody = document.getElementById('checkinsTable');
    tbody.innerHTML = '';
    
    if (filteredCheckins.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="text-center text-muted py-4">
                    <i class="fas fa-search fa-2x mb-2"></i>
                    <p>没有找到符合条件的打卡记录</p>
                </td>
            </tr>
        `;
        return;
    }
    
    filteredCheckins.forEach(checkin => {
        const row = document.createElement('tr');
        const hasAudio = checkin.audio_file && checkin.audio_file.length > 0;
        const audioStatus = hasAudio 
            ? '<span class="badge bg-success"><i class="fas fa-check-circle"></i> 已上传</span>' 
            : '<span class="badge bg-secondary"><i class="fas fa-times-circle"></i> 无音频</span>';
        
        row.innerHTML = `
            <td>${formatDateTime(checkin.created_at)}</td>
            <td>${checkin.student_name}</td>
            <td>${checkin.course_title}</td>
            <td><span class="badge bg-success">${checkin.score} 分</span></td>
            <td>${audioStatus}</td>
            <td>
                <div class="action-buttons">
                    ${hasAudio ? `
                        <button class="btn-icon edit" onclick='showAudioPlayer(${JSON.stringify(checkin)})' title="播放录音">
                            <i class="fas fa-play"></i>
                        </button>
                    ` : `
                        <button class="btn-icon edit" disabled title="无音频文件">
                            <i class="fas fa-volume-mute"></i>
                        </button>
                    `}
                </div>
            </td>
        `;
        tbody.appendChild(row);
    });
}

// 显示音频播放器模态框
let currentCheckinData = null;

function showAudioPlayer(checkin) {
    currentCheckinData = checkin;
    
    // 填充打卡信息
    document.getElementById('playerStudentName').textContent = checkin.student_name;
    document.getElementById('playerCourseName').textContent = checkin.course_title;
    document.getElementById('playerCheckinTime').textContent = formatDateTime(checkin.created_at);
    document.getElementById('playerScore').textContent = checkin.score + ' 分';
    
    // 设置音频源
    const audioPlayer = document.getElementById('audioPlayer');
    if (checkin.audio_file) {
        // 构建音频URL
        const audioUrl = `/api/audio/${checkin.audio_file}`;
        audioPlayer.src = audioUrl;
        
        // 显示模态框
        const modal = new bootstrap.Modal(document.getElementById('audioPlayerModal'));
        modal.show();
    } else {
        alert('该记录没有音频文件');
    }
}

// 下载音频
function downloadAudio() {
    if (currentCheckinData && currentCheckinData.audio_file) {
        const audioUrl = `/api/audio/${currentCheckinData.audio_file}`;
        const link = document.createElement('a');
        link.href = audioUrl;
        link.download = `${currentCheckinData.student_name}_${currentCheckinData.course_title}_${new Date(currentCheckinData.created_at).toLocaleDateString()}.wav`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    } else {
        alert('无法下载音频文件');
    }
}

// 旧的播放函数（保持兼容性）
function playAudio(audioUrl) {
    if (audioUrl) {
        const audio = new Audio(audioUrl);
        audio.play().catch(error => {
            console.error('播放音频失败：', error);
            alert('无法播放音频');
        });
    } else {
        alert('该记录没有音频文件');
    }
}

// 加载分析数据
async function loadAnalytics() {
    try {
        // 加载进度分析图表
        const progressResponse = await fetch('/api/admin/progress-analytics', {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (progressResponse.ok) {
            const progressData = await progressResponse.json();
            renderProgressChart(progressData);
        }
        
        // 加载分数分布图表
        const scoreResponse = await fetch('/api/admin/score-distribution', {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (scoreResponse.ok) {
            const scoreData = await scoreResponse.json();
            renderScoreDistributionChart(scoreData);
        }
        
        // 加载详细报告
        await loadAnalyticsReport();
        
    } catch (error) {
        console.error('加载分析数据错误：', error);
    }
}

// 渲染进度图表
function renderProgressChart(data) {
    const ctx = document.getElementById('progressChart').getContext('2d');
    
    if (charts.progress) {
        charts.progress.destroy();
    }
    
    charts.progress = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: data.labels,
            datasets: [{
                label: '完成率',
                data: data.values,
                backgroundColor: '#1e40af'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    beginAtZero: true,
                    max: 100
                }
            }
        }
    });
}

// 渲染分数分布图表
function renderScoreDistributionChart(data) {
    const ctx = document.getElementById('scoreDistributionChart').getContext('2d');
    
    if (charts.scoreDistribution) {
        charts.scoreDistribution.destroy();
    }
    
    charts.scoreDistribution = new Chart(ctx, {
        type: 'pie',
        data: {
            labels: data.labels,
            datasets: [{
                data: data.values,
                backgroundColor: [
                    '#dc2626',
                    '#d97706',
                    '#059669'
                ]
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom'
                }
            }
        }
    });
}

// 加载分析报告
async function loadAnalyticsReport() {
    try {
        const response = await fetch('/api/admin/analytics-report', {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (response.ok) {
            const report = await response.json();
            renderAnalyticsReport(report);
        }
    } catch (error) {
        console.error('加载分析报告错误：', error);
    }
}

// 渲染分析报告
function renderAnalyticsReport(report) {
    const container = document.getElementById('analyticsReport');
    container.innerHTML = `
        <div class="row">
            <div class="col-md-6">
                <h5>学习概况</h5>
                <ul class="list-unstyled">
                    <li><strong>总学生数：</strong> ${report.total_students}</li>
                    <li><strong>活跃学生：</strong> ${report.active_students}</li>
                    <li><strong>平均参与度：</strong> ${report.average_participation}%</li>
                </ul>
            </div>
            <div class="col-md-6">
                <h5>成绩分析</h5>
                <ul class="list-unstyled">
                    <li><strong>平均分数：</strong> ${Math.round(report.average_score)}</li>
                    <li><strong>优秀率：</strong> ${report.excellent_rate}%</li>
                    <li><strong>及格率：</strong> ${report.pass_rate}%</li>
                </ul>
            </div>
        </div>
    `;
}

// 批量操作相关函数
function bindCheckboxEvents(type) {
    const checkboxes = document.querySelectorAll(`.${type}-checkbox`);
    const selectAll = document.getElementById(`selectAll${type.charAt(0).toUpperCase() + type.slice(1)}s`);
    
    checkboxes.forEach(checkbox => {
        checkbox.addEventListener('change', updateBatchActions);
    });
    
    if (selectAll) {
        selectAll.addEventListener('change', function() {
            checkboxes.forEach(checkbox => {
                checkbox.checked = this.checked;
            });
            updateBatchActions();
        });
    }
}

function updateBatchActions() {
    const checkedBoxes = document.querySelectorAll('.course-checkbox:checked');
    const batchActions = document.getElementById('courseBatchActions');
    const countSpan = document.getElementById('selectedCourseCount');
    
    if (checkedBoxes.length > 0) {
        batchActions.classList.add('show');
        countSpan.textContent = checkedBoxes.length;
    } else {
        batchActions.classList.remove('show');
    }
}

function toggleSelectAll(type) {
    const selectAll = document.getElementById(`selectAll${type.charAt(0).toUpperCase() + type.slice(1)}s`);
    const checkboxes = document.querySelectorAll(`.${type}-checkbox`);
    
    checkboxes.forEach(checkbox => {
        checkbox.checked = selectAll.checked;
    });
    updateBatchActions();
}

// 批量操作函数
async function batchEnableCourses() {
    const checkedBoxes = document.querySelectorAll('.course-checkbox:checked');
    const courseIds = Array.from(checkedBoxes).map(cb => cb.value);
    
    if (courseIds.length === 0) return;
    
    try {
        const response = await fetch('/api/courses/batch-enable', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${currentToken}`
            },
            body: JSON.stringify({ course_ids: courseIds })
        });
        
        if (response.ok) {
            alert('批量启用成功');
            await loadCourses();
        } else {
            alert('批量启用失败');
        }
    } catch (error) {
        console.error('批量启用错误：', error);
        alert('批量启用失败');
    }
}

async function batchDisableCourses() {
    const checkedBoxes = document.querySelectorAll('.course-checkbox:checked');
    const courseIds = Array.from(checkedBoxes).map(cb => cb.value);
    
    if (courseIds.length === 0) return;
    
    try {
        const response = await fetch('/api/courses/batch-disable', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${currentToken}`
            },
            body: JSON.stringify({ course_ids: courseIds })
        });
        
        if (response.ok) {
            alert('批量禁用成功');
            await loadCourses();
        } else {
            alert('批量禁用失败');
        }
    } catch (error) {
        console.error('批量禁用错误：', error);
        alert('批量禁用失败');
    }
}

async function batchDeleteCourses() {
    const checkedBoxes = document.querySelectorAll('.course-checkbox:checked');
    const courseIds = Array.from(checkedBoxes).map(cb => cb.value);
    
    if (courseIds.length === 0) return;
    
    if (!confirm(`确定要删除选中的 ${courseIds.length} 个课程吗？此操作不可恢复。`)) {
        return;
    }
    
    try {
        const response = await fetch('/api/courses/batch-delete', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${currentToken}`
            },
            body: JSON.stringify({ course_ids: courseIds })
        });
        
        if (response.ok) {
            alert('批量删除成功');
            await loadCourses();
        } else {
            alert('批量删除失败');
        }
    } catch (error) {
        console.error('批量删除错误：', error);
        alert('批量删除失败');
    }
}

// 导出功能
function exportStudentData() {
    // 这里可以实现导出学生数据的功能
    alert('导出功能开发中...');
}

function exportCheckinData() {
    // 这里可以实现导出打卡数据的功能
    alert('导出功能开发中...');
}

// 保存设置
function saveSettings() {
    alert('设置保存成功');
}

// 退出登录
// ============ 课程安排管理 ============

// 加载课程安排列表
async function loadAssignments() {
    try {
        const response = await fetch('/api/assignments', {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (response.ok) {
            assignments = await response.json();
            renderAssignments();
        } else {
            console.error('加载课程安排失败');
        }
    } catch (error) {
        console.error('加载课程安排错误：', error);
    }
}

// 渲染课程安排列表
function renderAssignments() {
    const tbody = document.getElementById('assignmentsTable');
    if (!tbody) return;
    
    const filteredAssignments = filterAssignmentsList();
    
    if (filteredAssignments.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; padding: 40px;">暂无课程安排</td></tr>';
        return;
    }
    
    tbody.innerHTML = filteredAssignments.map(assignment => {
        const statusBadge = getAssignmentStatusBadge(assignment.status);
        const progress = assignment.checkin_id ? '已完成' : '未完成';
        const progressClass = assignment.checkin_id ? 'text-success' : 'text-warning';
        
        return `
            <tr>
                <td>
                    <div class="fw-bold">${assignment.title}</div>
                    ${assignment.description ? `<small class="text-muted">${assignment.description}</small>` : ''}
                </td>
                <td>${assignment.student_name}</td>
                <td>
                    <div>${assignment.course_title}</div>
                    <small class="text-muted">${assignment.course_content.substring(0, 30)}...</small>
                </td>
                <td><small>${assignment.start_time ? formatDateTime(assignment.start_time) : '-'}</small></td>
                <td><small>${assignment.due_time ? formatDateTime(assignment.due_time) : '-'}</small></td>
                <td>${statusBadge}</td>
                <td><span class="${progressClass}">${progress}</span></td>
                <td>
                    <button class="btn btn-sm btn-outline-primary" onclick="viewAssignmentDetail(${assignment.id})">
                        <i class="fas fa-eye"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deleteAssignment(${assignment.id})">
                        <i class="fas fa-trash"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

// 获取任务状态徽章
function getAssignmentStatusBadge(status) {
    const badges = {
        pending: '<span class="badge bg-warning">待完成</span>',
        completed: '<span class="badge bg-success">已完成</span>',
        overdue: '<span class="badge bg-danger">已逾期</span>'
    };
    return badges[status] || '<span class="badge bg-secondary">未知</span>';
}

// 筛选课程安排列表
function filterAssignmentsList() {
    const searchTerm = document.getElementById('assignmentSearch')?.value.toLowerCase() || '';
    const statusFilter = document.getElementById('assignmentStatusFilter')?.value || '';
    
    return assignments.filter(assignment => {
        const matchSearch = !searchTerm || 
            assignment.title.toLowerCase().includes(searchTerm) ||
            assignment.student_name.toLowerCase().includes(searchTerm) ||
            assignment.course_title.toLowerCase().includes(searchTerm);
        
        const matchStatus = !statusFilter || assignment.status === statusFilter;
        
        return matchSearch && matchStatus;
    });
}

// 搜索课程安排
function filterAssignments() {
    renderAssignments();
}

// 显示创建课程安排模态框
async function showCreateAssignmentModal() {
    // 清空表单
    document.getElementById('assignmentForm').reset();
    document.getElementById('assignmentId').value = '';
    document.getElementById('assignmentModalTitle').textContent = '新建课程安排';
    
    // 加载学生列表
    await loadStudentsForAssignment();
    
    // 加载课程列表
    await loadCoursesForAssignment();
    
    // 设置默认时间
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    document.getElementById('assignmentStartTime').value = formatDateTimeLocal(now);
    document.getElementById('assignmentDueTime').value = formatDateTimeLocal(tomorrow);
    
    // 显示模态框
    const modal = new bootstrap.Modal(document.getElementById('assignmentModal'));
    modal.show();
}

// 加载学生列表到下拉框
async function loadStudentsForAssignment() {
    try {
        // 使用管理员接口获取所有学生，而不是只获取有打卡记录的学生
        const response = await fetch('/api/admin/students', {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (response.ok) {
            const students = await response.json();
            const select = document.getElementById('assignmentStudent');
            select.innerHTML = '<option value="">请选择学生</option>' + 
                students.map(s => `<option value="${s.id}">${s.username} (${s.email || '无邮箱'})</option>`).join('');
        }
    } catch (error) {
        console.error('加载学生列表错误：', error);
    }
}

// 加载课程列表到下拉框
async function loadCoursesForAssignment() {
    try {
        const response = await fetch('/api/courses', {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (response.ok) {
            const courses = await response.json();
            const select = document.getElementById('assignmentCourse');
            select.innerHTML = '<option value="">请选择课程</option>' + 
                courses.map(c => `<option value="${c.id}">${c.title}</option>`).join('');
        }
    } catch (error) {
        console.error('加载课程列表错误：', error);
    }
}

// 保存课程安排
async function saveAssignment() {
    const studentId = document.getElementById('assignmentStudent').value;
    const courseId = document.getElementById('assignmentCourse').value;
    const title = document.getElementById('assignmentTitle').value;
    const description = document.getElementById('assignmentDescription').value;
    const startTime = document.getElementById('assignmentStartTime').value;
    const dueTime = document.getElementById('assignmentDueTime').value;
    
    if (!studentId || !courseId) {
        alert('请选择学生和课程');
        return;
    }
    
    if (!dueTime) {
        alert('请设置截止时间');
        return;
    }
    
    const data = {
        student_id: parseInt(studentId),
        course_id: parseInt(courseId),
        title: title || undefined,
        description: description || '',
        start_time: startTime ? new Date(startTime).toISOString() : undefined,
        due_time: new Date(dueTime).toISOString()
    };
    
    try {
        const response = await fetch('/api/assignments', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${currentToken}`
            },
            body: JSON.stringify(data)
        });
        
        const result = await response.json();
        
        if (response.ok) {
            alert('课程安排创建成功！');
            bootstrap.Modal.getInstance(document.getElementById('assignmentModal')).hide();
            await loadAssignments();
        } else {
            alert('创建失败：' + result.error);
        }
    } catch (error) {
        console.error('保存课程安排错误：', error);
        alert('保存失败，请检查网络连接');
    }
}

// 查看课程安排详情
async function viewAssignmentDetail(assignmentId) {
    try {
        const response = await fetch(`/api/assignments/${assignmentId}`, {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (response.ok) {
            const assignment = await response.json();
            alert(`任务详情：\n\n` +
                `标题：${assignment.title}\n` +
                `学生：${assignment.student_name}\n` +
                `课程：${assignment.course_title}\n` +
                `内容：${assignment.course_content}\n` +
                `描述：${assignment.description || '无'}\n` +
                `开始时间：${assignment.start_time ? formatDateTime(assignment.start_time) : '未设置'}\n` +
                `截止时间：${assignment.due_time ? formatDateTime(assignment.due_time) : '未设置'}\n` +
                `状态：${assignment.status}\n` +
                `完成时间：${assignment.completed_at ? formatDateTime(assignment.completed_at) : '未完成'}`
            );
        }
    } catch (error) {
        console.error('查看详情错误：', error);
    }
}

// 删除课程安排
async function deleteAssignment(assignmentId) {
    if (!confirm('确定要删除这个课程安排吗？')) {
        return;
    }
    
    try {
        const response = await fetch(`/api/assignments/${assignmentId}`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        if (response.ok) {
            alert('课程安排已删除');
            await loadAssignments();
        } else {
            const result = await response.json();
            alert('删除失败：' + result.error);
        }
    } catch (error) {
        console.error('删除课程安排错误：', error);
        alert('删除失败，请检查网络连接');
    }
}

// ============ 用户管理 ============

function logout() {
    if (confirm('确定要退出登录吗？')) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        currentToken = null;
        currentUser = null;
        showLoginPage();
    }
}

// 工具函数
function formatDate(dateString) {
    return new Date(dateString).toLocaleDateString('zh-CN');
}

function formatDateTime(dateString) {
    return new Date(dateString).toLocaleString('zh-CN');
}

function formatDateTimeLocal(date) {
    // 转换为 datetime-local 输入格式 (YYYY-MM-DDTHH:MM)
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}`;
}

// ========== 学生管理功能 ==========

// 显示新增学生模态框
function showAddStudentModal() {
    // 清空表单
    document.getElementById('addStudentForm').reset();
    
    // 显示模态框
    const modal = new bootstrap.Modal(document.getElementById('addStudentModal'));
    modal.show();
}

// 保存新学生
async function saveNewStudent() {
    const username = document.getElementById('newStudentUsername').value.trim();
    const password = document.getElementById('newStudentPassword').value;
    const passwordConfirm = document.getElementById('newStudentPasswordConfirm').value;
    const email = document.getElementById('newStudentEmail').value.trim();
    
    // 验证
    if (!username) {
        alert('请输入用户名');
        return;
    }
    
    if (!password) {
        alert('请输入密码');
        return;
    }
    
    if (password.length < 6) {
        alert('密码至少需要6位字符');
        return;
    }
    
    if (password !== passwordConfirm) {
        alert('两次输入的密码不一致');
        return;
    }
    
    try {
        const response = await fetch('/api/admin/students', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${currentToken}`
            },
            body: JSON.stringify({
                username: username,
                password: password,
                email: email || null
            })
        });
        
        const result = await response.json();
        
        if (response.ok) {
            alert('学生创建成功！\n\n登录信息：\n用户名：' + username + '\n密码：' + password + '\n\n请将登录信息告知学生。');
            
            // 关闭模态框
            const modal = bootstrap.Modal.getInstance(document.getElementById('addStudentModal'));
            modal.hide();
            
            // 重新加载学生列表
            await loadStudents();
        } else {
            alert('创建失败：' + (result.error || '未知错误'));
        }
    } catch (error) {
        console.error('创建学生错误：', error);
        alert('创建失败，请检查网络连接');
    }
}

// 删除学生
async function deleteStudent(studentId, studentName) {
    if (!confirm(`确定要删除学生 "${studentName}" 吗？\n\n删除后将同时删除：\n- 该学生的所有打卡记录\n- 该学生的所有课程安排\n- 该学生的所有成就记录\n- 该学生的账号\n\n此操作不可恢复！`)) {
        return;
    }
    
    try {
        const response = await fetch(`/api/admin/students/${studentId}`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        const result = await response.json();
        
        if (response.ok) {
            alert('学生删除成功');
            await loadStudents();
        } else {
            alert('删除失败：' + (result.error || '未知错误'));
        }
    } catch (error) {
        console.error('删除学生错误：', error);
        alert('删除失败，请检查网络连接');
    }
}

// ============ 批量排课功能 ============

// 显示批量排课模态框
async function showBatchAssignmentModal() {
    // 清空表单
    document.getElementById('batchAssignmentForm').reset();
    document.getElementById('studentCheckboxes').innerHTML = '';
    document.getElementById('courseRows').innerHTML = '';
    document.getElementById('duplicateCheckResult').style.display = 'none';
    document.getElementById('batchProgress').style.display = 'none';
    document.getElementById('batchResult').style.display = 'none';
    
    // 加载学生列表
    await loadStudentsForBatch();
    
    // 加载课程列表
    await loadCoursesForBatch();
    
    // 添加第一个课程行
    addCourseRow();
    
    // 显示模态框
    const modal = new bootstrap.Modal(document.getElementById('batchAssignmentModal'));
    modal.show();
}

// 加载学生列表到批量排课模态框
async function loadStudentsForBatch() {
    try {
        console.log('开始加载学生列表...');
        const response = await fetch('/api/admin/students', {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        console.log('API响应状态：', response.status);
        const result = await response.json();
        console.log('API响应数据：', result);
        
        if (response.ok) {
            // API返回的是直接的学生数组，不是包装对象
            students = Array.isArray(result) ? result : (result.students || []);
            console.log('加载的学生列表：', students);
            console.log('学生数量：', students.length);
            renderStudentCheckboxes();
        } else {
            console.error('加载学生列表错误：', result.error);
            students = [];
            renderStudentCheckboxes();
        }
    } catch (error) {
        console.error('加载学生列表错误：', error);
        students = [];
        renderStudentCheckboxes();
    }
}

// 渲染学生复选框
function renderStudentCheckboxes() {
    const container = document.getElementById('studentCheckboxes');
    console.log('开始渲染学生复选框，容器：', container);
    
    if (!container) {
        console.error('找不到 studentCheckboxes 容器元素');
        return;
    }
    
    container.innerHTML = '';
    
    console.log('渲染学生复选框，学生数量：', students.length);
    console.log('学生数据：', students);
    
    if (students.length === 0) {
        container.innerHTML = '<div class="col-12 text-center text-muted">暂无学生数据</div>';
        console.log('学生列表为空，显示提示信息');
        return;
    }
    
    students.forEach((student, index) => {
        console.log(`渲染第${index + 1}个学生：`, student);
        const col = document.createElement('div');
        col.className = 'col-md-4 col-sm-6';
        col.innerHTML = `
            <div class="form-check student-checkbox-item">
                <input class="form-check-input" type="checkbox" value="${student.id}" id="student_${student.id}">
                <label class="form-check-label" for="student_${student.id}">
                    ${student.username}
                </label>
            </div>
        `;
        container.appendChild(col);
    });
    
    console.log('学生复选框渲染完成，容器内容：', container.innerHTML);
}

// 加载课程列表到批量排课模态框
async function loadCoursesForBatch() {
    try {
        const response = await fetch('/api/courses', {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });
        
        const result = await response.json();
        
        if (response.ok) {
            // API返回的是直接的课程数组，不是包装对象
            courses = Array.isArray(result) ? result : (result.courses || []);
            console.log('加载的课程列表：', courses);
        } else {
            console.error('加载课程列表错误：', result.error);
        }
    } catch (error) {
        console.error('加载课程列表错误：', error);
    }
}

// 全选学生
function selectAllStudents() {
    document.querySelectorAll('#studentCheckboxes input[type="checkbox"]').forEach(checkbox => {
        checkbox.checked = true;
    });
}

// 取消全选学生
function deselectAllStudents() {
    document.querySelectorAll('#studentCheckboxes input[type="checkbox"]').forEach(checkbox => {
        checkbox.checked = false;
    });
}

// 添加课程行
function addCourseRow() {
    const container = document.getElementById('courseRows');
    const rowIndex = container.children.length + 1;
    
    console.log('添加课程行，当前课程数量：', courses.length);
    
    // 计算默认日期（从今天开始）
    const today = new Date();
    const defaultDate = new Date(today.getTime() + (rowIndex - 1) * 24 * 60 * 60 * 1000);
    const dateStr = defaultDate.toISOString().split('T')[0];
    
    const row = document.createElement('div');
    row.className = 'course-row';
    row.innerHTML = `
        <div class="course-row-header">
            <span class="course-row-number">课程 ${rowIndex}</span>
            <button type="button" class="remove-course-btn" onclick="removeCourseRow(this)" title="删除课程">
                <i class="fas fa-times"></i>
            </button>
        </div>
        <div class="course-row-fields">
            <div>
                <label class="form-label">选择课程 *</label>
                <select class="form-select course-select" required>
                    <option value="">请选择课程</option>
                    ${courses.map(course => `<option value="${course.id}">${course.title}</option>`).join('')}
                </select>
            </div>
            <div>
                <label class="form-label">完成日期 *</label>
                <input type="date" class="form-control course-date" value="${dateStr}" required>
            </div>
            <div>
                <label class="form-label">开始时间</label>
                <input type="time" class="form-control course-start-time" value="17:00">
            </div>
            <div>
                <label class="form-label">结束时间</label>
                <input type="time" class="form-control course-end-time" value="23:59">
            </div>
        </div>
    `;
    
    container.appendChild(row);
}

// 删除课程行
function removeCourseRow(button) {
    const row = button.closest('.course-row');
    row.remove();
    
    // 重新编号
    renumberCourseRows();
}

// 重新编号课程行
function renumberCourseRows() {
    const rows = document.querySelectorAll('.course-row');
    rows.forEach((row, index) => {
        const numberSpan = row.querySelector('.course-row-number');
        numberSpan.textContent = `课程 ${index + 1}`;
    });
}

// 快速填充日期
function quickFillDates() {
    const startDate = prompt('请输入开始日期（YYYY-MM-DD格式）：');
    if (!startDate) return;
    
    try {
        const start = new Date(startDate);
        if (isNaN(start.getTime())) {
            alert('日期格式错误，请使用 YYYY-MM-DD 格式');
            return;
        }
        
        const rows = document.querySelectorAll('.course-row');
        rows.forEach((row, index) => {
            const dateInput = row.querySelector('.course-date');
            const currentDate = new Date(start.getTime() + index * 24 * 60 * 60 * 1000);
            dateInput.value = currentDate.toISOString().split('T')[0];
        });
        
        alert(`已填充 ${rows.length} 个课程的连续日期`);
    } catch (error) {
        alert('日期填充失败：' + error.message);
    }
}

// 验证批量排课表单
function validateBatchAssignment() {
    // 检查是否选择了学生
    const selectedStudents = document.querySelectorAll('#studentCheckboxes input[type="checkbox"]:checked');
    if (selectedStudents.length === 0) {
        alert('请至少选择一个学生');
        return false;
    }
    
    // 检查是否添加了课程
    const courseRows = document.querySelectorAll('.course-row');
    if (courseRows.length === 0) {
        alert('请至少添加一个课程');
        return false;
    }
    
    // 验证每个课程行
    for (let i = 0; i < courseRows.length; i++) {
        const row = courseRows[i];
        const courseSelect = row.querySelector('.course-select');
        const dateInput = row.querySelector('.course-date');
        
        if (!courseSelect.value) {
            alert(`第 ${i + 1} 个课程未选择课程`);
            return false;
        }
        
        if (!dateInput.value) {
            alert(`第 ${i + 1} 个课程未设置完成日期`);
            return false;
        }
        
        // 检查日期不能是过去
        const selectedDate = new Date(dateInput.value);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        
        if (selectedDate < today) {
            alert(`第 ${i + 1} 个课程的完成日期不能是过去的日期`);
            return false;
        }
    }
    
    return true;
}

// 提交批量排课
async function submitBatchAssignment() {
    if (!validateBatchAssignment()) {
        return;
    }
    
    // 收集选中的学生
    const selectedStudents = Array.from(document.querySelectorAll('#studentCheckboxes input[type="checkbox"]:checked'))
        .map(checkbox => parseInt(checkbox.value));
    
    // 收集课程数据
    const courseRows = document.querySelectorAll('.course-row');
    const coursesData = [];
    
    courseRows.forEach(row => {
        const courseSelect = row.querySelector('.course-select');
        const dateInput = row.querySelector('.course-date');
        const startTimeInput = row.querySelector('.course-start-time');
        const endTimeInput = row.querySelector('.course-end-time');
        
        const courseId = parseInt(courseSelect.value);
        const dueDate = dateInput.value;
        const startTime = `${dueDate}T${startTimeInput.value}:00`;
        const endTime = `${dueDate}T${endTimeInput.value}:00`;
        
        coursesData.push({
            course_id: courseId,
            due_date: dueDate,
            start_time: startTime,
            end_time: endTime
        });
    });
    
    // 检查是否跳过重复作业
    const skipDuplicates = document.getElementById('skipDuplicates').checked;
    
    // 显示进度条
    document.getElementById('batchProgress').style.display = 'block';
    document.getElementById('submitBatchBtn').disabled = true;
    
    try {
        const response = await fetch('/api/assignments/batch', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${currentToken}`
            },
            body: JSON.stringify({
                student_ids: selectedStudents,
                courses: coursesData,
                skip_duplicates: skipDuplicates
            })
        });
        
        const result = await response.json();
        
        // 隐藏进度条
        document.getElementById('batchProgress').style.display = 'none';
        document.getElementById('submitBatchBtn').disabled = false;
        
        if (response.ok) {
            // 显示结果统计
            showBatchResult(result);
            
            // 重新加载作业列表
            await loadAssignments();
            
            // 3秒后关闭模态框
            setTimeout(() => {
                const modal = bootstrap.Modal.getInstance(document.getElementById('batchAssignmentModal'));
                modal.hide();
            }, 3000);
        } else {
            alert('批量排课失败：' + result.error);
        }
    } catch (error) {
        console.error('批量排课错误：', error);
        alert('批量排课失败，请检查网络连接');
        
        // 隐藏进度条
        document.getElementById('batchProgress').style.display = 'none';
        document.getElementById('submitBatchBtn').disabled = false;
    }
}

// 显示批量排课结果
function showBatchResult(result) {
    const resultDiv = document.getElementById('batchResult');
    const statisticsDiv = document.getElementById('resultStatistics');
    
    const stats = result.statistics;
    
    statisticsDiv.innerHTML = `
        <div class="result-stat-item">
            <span class="stat-label">总请求数：</span>
            <span class="stat-value">${stats.total_requested}</span>
        </div>
        <div class="result-stat-item">
            <span class="stat-label">成功创建：</span>
            <span class="stat-value" style="color: var(--success-color);">${stats.created_count}</span>
        </div>
        <div class="result-stat-item">
            <span class="stat-label">跳过重复：</span>
            <span class="stat-value" style="color: var(--warning-color);">${stats.skipped_count}</span>
        </div>
        <div class="result-stat-item">
            <span class="stat-label">重复总数：</span>
            <span class="stat-value" style="color: var(--info-color);">${stats.duplicate_count}</span>
        </div>
    `;
    
    resultDiv.style.display = 'block';
    
    // 如果有重复作业，显示详细信息
    if (result.duplicates && result.duplicates.length > 0) {
        const duplicateListDiv = document.getElementById('duplicateList');
        duplicateListDiv.innerHTML = result.duplicates.map(dup => 
            `<div class="duplicate-item">
                <strong>${dup.student_name}</strong> - ${dup.course_title}
                ${dup.due_time ? ` (截止: ${new Date(dup.due_time).toLocaleDateString()})` : ''}
            </div>`
        ).join('');
        
        document.getElementById('duplicateCheckResult').style.display = 'block';
    }
}