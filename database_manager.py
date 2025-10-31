#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
数据库管理工具
提供完整的数据库可视化和管理功能
"""
import sqlite3
import json
import os
from datetime import datetime

class DatabaseManager:
    def __init__(self, db_path='guoxue.db'):
        self.db_path = db_path
        self.conn = sqlite3.connect(db_path)
        self.cursor = self.conn.cursor()
    
    def get_database_info(self):
        """获取数据库基本信息"""
        # 获取所有表
        self.cursor.execute("SELECT name FROM sqlite_master WHERE type='table';")
        tables = self.cursor.fetchall()
        
        info = {
            "database_name": os.path.basename(self.db_path),
            "database_type": "SQLite",
            "total_tables": len(tables),
            "tables": [],
            "total_records": 0,
            "check_time": datetime.now().isoformat()
        }
        
        for table in tables:
            table_name = table[0]
            # 注释掉过滤，显示所有表包括系统表
            # if table_name == 'sqlite_sequence':
            #     continue
                
            # 获取表结构
            self.cursor.execute(f"PRAGMA table_info({table_name});")
            columns = self.cursor.fetchall()
            
            # 获取行数
            self.cursor.execute(f"SELECT COUNT(*) FROM {table_name};")
            row_count = self.cursor.fetchone()[0]
            info["total_records"] += row_count
            
            # 获取示例数据
            self.cursor.execute(f"SELECT * FROM {table_name} LIMIT 3;")
            sample_data = self.cursor.fetchall()
            
            table_info = {
                "name": table_name,
                "columns": [],
                "row_count": row_count,
                "sample_data": sample_data
            }
            
            for col in columns:
                col_info = {
                    "name": col[1],
                    "type": col[2],
                    "not_null": bool(col[3]),
                    "default_value": col[4],
                    "primary_key": bool(col[5])
                }
                table_info["columns"].append(col_info)
            
            info["tables"].append(table_info)
        
        return info
    
    def generate_comprehensive_report(self):
        """生成综合数据库报告"""
        info = self.get_database_info()
        
        # 生成HTML报告
        html_content = f"""
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>AI诵读项目 - 数据库综合报告</title>
    <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/mermaid/dist/mermaid.min.js"></script>
    <style>
        * {{
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }}
        
        body {{
            font-family: 'Microsoft YaHei', Arial, sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            min-height: 100vh;
            padding: 20px;
        }}
        
        .container {{
            max-width: 1400px;
            margin: 0 auto;
            background: white;
            border-radius: 20px;
            box-shadow: 0 20px 40px rgba(0,0,0,0.1);
            overflow: hidden;
        }}
        
        .header {{
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            padding: 30px;
            text-align: center;
        }}
        
        .header h1 {{
            font-size: 2.5em;
            margin-bottom: 10px;
            text-shadow: 2px 2px 4px rgba(0,0,0,0.3);
        }}
        
        .nav-tabs {{
            display: flex;
            background: #f8f9fa;
            border-bottom: 1px solid #dee2e6;
        }}
        
        .nav-tab {{
            flex: 1;
            padding: 15px 20px;
            text-align: center;
            cursor: pointer;
            border: none;
            background: transparent;
            font-size: 1.1em;
            transition: all 0.3s ease;
        }}
        
        .nav-tab.active {{
            background: #3498db;
            color: white;
        }}
        
        .nav-tab:hover {{
            background: #e9ecef;
        }}
        
        .nav-tab.active:hover {{
            background: #2980b9;
        }}
        
        .tab-content {{
            display: none;
            padding: 30px;
        }}
        
        .tab-content.active {{
            display: block;
        }}
        
        .stats-grid {{
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 20px;
            margin-bottom: 30px;
        }}
        
        .stat-card {{
            background: white;
            padding: 20px;
            border-radius: 15px;
            text-align: center;
            box-shadow: 0 5px 15px rgba(0,0,0,0.1);
            transition: transform 0.3s ease;
        }}
        
        .stat-card:hover {{
            transform: translateY(-5px);
        }}
        
        .stat-number {{
            font-size: 2.5em;
            font-weight: bold;
            color: #3498db;
            margin-bottom: 10px;
        }}
        
        .stat-label {{
            color: #7f8c8d;
            font-size: 1.1em;
        }}
        
        .tables-grid {{
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(400px, 1fr));
            gap: 30px;
        }}
        
        .table-card {{
            background: white;
            border-radius: 15px;
            box-shadow: 0 10px 30px rgba(0,0,0,0.1);
            overflow: hidden;
            transition: transform 0.3s ease;
        }}
        
        .table-card:hover {{
            transform: translateY(-5px);
        }}
        
        .table-header {{
            background: #3498db;
            color: white;
            padding: 20px;
            text-align: center;
            font-size: 1.3em;
            font-weight: bold;
        }}
        
        .table-body {{
            padding: 0;
        }}
        
        .field-row {{
            display: flex;
            padding: 12px 20px;
            border-bottom: 1px solid #ecf0f1;
            align-items: center;
        }}
        
        .field-row:last-child {{
            border-bottom: none;
        }}
        
        .field-row:nth-child(even) {{
            background: #f8f9fa;
        }}
        
        .field-name {{
            flex: 1;
            font-weight: bold;
            color: #2c3e50;
        }}
        
        .field-type {{
            flex: 1;
            color: #7f8c8d;
            font-family: 'Courier New', monospace;
        }}
        
        .field-constraint {{
            flex: 1;
            color: #e74c3c;
            font-size: 0.9em;
        }}
        
        .field-description {{
            flex: 2;
            color: #7f8c8d;
            font-size: 0.9em;
        }}
        
        .chart-container {{
            background: white;
            border-radius: 15px;
            padding: 30px;
            margin: 20px 0;
            box-shadow: 0 10px 30px rgba(0,0,0,0.1);
        }}
        
        .mermaid {{
            text-align: center;
            background: white;
            border-radius: 15px;
            padding: 20px;
            box-shadow: 0 10px 30px rgba(0,0,0,0.1);
        }}
        
        .footer {{
            background: #2c3e50;
            color: white;
            padding: 20px;
            text-align: center;
        }}
        
        @media (max-width: 768px) {{
            .tables-grid {{
                grid-template-columns: 1fr;
            }}
            
            .field-row {{
                flex-direction: column;
                align-items: flex-start;
            }}
            
            .field-name, .field-type, .field-constraint, .field-description {{
                flex: none;
                width: 100%;
                margin-bottom: 5px;
            }}
        }}
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>AI诵读项目数据库综合报告</h1>
            <p>完整的数据库结构分析和可视化</p>
            <p>更新时间: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}</p>
        </div>
        
        <div class="nav-tabs">
            <button class="nav-tab active" onclick="showTab('overview')">概览</button>
            <button class="nav-tab" onclick="showTab('tables')">表结构</button>
            <button class="nav-tab" onclick="showTab('charts')">图表</button>
            <button class="nav-tab" onclick="showTab('er')">ER图</button>
        </div>
        
        <div id="overview" class="tab-content active">
            <div class="stats-grid">
                <div class="stat-card">
                    <div class="stat-number">{info['total_tables']}</div>
                    <div class="stat-label">数据表</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number">{info['total_records']}</div>
                    <div class="stat-label">总记录数</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number">{sum(len(table['columns']) for table in info['tables'])}</div>
                    <div class="stat-label">字段总数</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number">SQLite</div>
                    <div class="stat-label">数据库类型</div>
                </div>
            </div>
            
            <div class="chart-container">
                <h3 style="text-align: center; margin-bottom: 20px; color: #2c3e50;">数据库概览</h3>
                <p style="text-align: center; color: #7f8c8d; line-height: 1.6;">
                    AI诵读项目数据库包含 {info['total_tables']} 个数据表，共 {info['total_records']} 条记录。
                    主要实体包括用户管理、课程管理、打卡记录等核心功能模块。
                    数据库采用SQLite轻量级数据库，支持完整的ACID事务特性。
                </p>
            </div>
        </div>
        
        <div id="tables" class="tab-content">
            <div class="tables-grid">
"""
        
        # 添加表信息
        for table in info['tables']:
            html_content += f"""
                <div class="table-card">
                    <div class="table-header">{table['name'].upper()}</div>
                    <div class="table-body">
"""
            
            for col in table['columns']:
                constraints = []
                if col['primary_key']:
                    constraints.append('PK')
                if col['not_null']:
                    constraints.append('NOT NULL')
                if col['default_value']:
                    constraints.append('DEFAULT')
                
                constraint_str = ' '.join(constraints)
                html_content += f"""
                        <div class="field-row">
                            <div class="field-name">{col['name']}</div>
                            <div class="field-type">{col['type']}</div>
                            <div class="field-constraint">{constraint_str}</div>
                            <div class="field-description">记录数: {table['row_count']}</div>
                        </div>
"""
            
            html_content += """
                    </div>
                </div>
"""
        
        html_content += """
            </div>
        </div>
        
        <div id="charts" class="tab-content">
            <div class="chart-container">
                <h3 style="text-align: center; margin-bottom: 20px; color: #2c3e50;">数据分布统计</h3>
                <canvas id="dataChart" width="400" height="200"></canvas>
            </div>
        </div>
        
        <div id="er" class="tab-content">
            <div class="mermaid">
"""
        
        # 添加Mermaid ER图
        mermaid_content = """
erDiagram
"""
        
        for table in info['tables']:
            mermaid_content += f"""
    {table['name'].upper()} {{
"""
            
            for col in table['columns']:
                col_name = col['name']
                col_type = col['type']
                is_pk = col['primary_key']
                is_not_null = col['not_null']
                
                field_display = col_name
                if is_pk:
                    field_display += " PK"
                if is_not_null:
                    field_display += " NOT NULL"
                
                mermaid_content += f"        {col_type} {field_display}\n"
            
            mermaid_content += "    }\n"
        
        mermaid_content += """
    USER ||--o{ COURSE : "creates"
    COURSE ||--o{ CHECKIN : "has"
    USER ||--o{ CHECKIN : "submits"
"""
        
        html_content += mermaid_content
        html_content += """
            </div>
        </div>
        
        <div class="footer">
            <p><strong>AI诵读智能评分系统</strong> - 数据库综合报告</p>
            <p>完整分析 | 交互式可视化 | 实时更新</p>
        </div>
    </div>
    
    <script>
        function showTab(tabName) {
            // 隐藏所有标签页
            const tabs = document.querySelectorAll('.tab-content');
            tabs.forEach(tab => tab.classList.remove('active'));
            
            // 移除所有按钮的active类
            const buttons = document.querySelectorAll('.nav-tab');
            buttons.forEach(button => button.classList.remove('active'));
            
            // 显示选中的标签页
            document.getElementById(tabName).classList.add('active');
            event.target.classList.add('active');
        }
        
        // 数据统计图表
        const ctx = document.getElementById('dataChart').getContext('2d');
        const dataChart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ["""
        
        # 添加表名标签
        for table in info['tables']:
            html_content += f"'{table['name']}',"
        
        html_content += """
                ],
                datasets: [{
                    data: ["""
        
        # 添加数据
        for table in info['tables']:
            html_content += f"{table['row_count']},"
        
        html_content += """
                    ],
                    backgroundColor: [
                        '#3498db',
                        '#e74c3c',
                        '#2ecc71',
                        '#f39c12',
                        '#9b59b6',
                        '#1abc9c'
                    ],
                    borderWidth: 2,
                    borderColor: '#fff'
                }]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: {
                            padding: 20,
                            usePointStyle: true
                        }
                    },
                    title: {
                        display: true,
                        text: '各表记录数分布',
                        font: {
                            size: 16,
                            weight: 'bold'
                        }
                    }
                }
            }
        });
        
        // 初始化Mermaid
        mermaid.initialize({
            startOnLoad: true,
            theme: 'default',
            flowchart: {
                useMaxWidth: true,
                htmlLabels: true
            },
            er: {
                useMaxWidth: true,
                htmlLabels: true
            }
        });
    </script>
</body>
</html>
"""
        
        # 保存HTML文件
        with open('database_comprehensive_report.html', 'w', encoding='utf-8') as f:
            f.write(html_content)
        
        # 保存JSON数据
        with open('database_info.json', 'w', encoding='utf-8') as f:
            json.dump(info, f, ensure_ascii=False, indent=2)
        
        print(f"数据库综合报告已生成: database_comprehensive_report.html")
        print(f"数据库信息已保存: database_info.json")
        
        return info
    
    def close(self):
        """关闭数据库连接"""
        self.conn.close()

def main():
    """主函数"""
    print("数据库管理工具启动...")
    
    # 创建数据库管理器
    db_manager = DatabaseManager()
    
    try:
        # 生成综合报告
        info = db_manager.generate_comprehensive_report()
        
        print(f"\n数据库分析完成:")
        print(f"- 数据表数量: {info['total_tables']}")
        print(f"- 总记录数: {info['total_records']}")
        print(f"- 字段总数: {sum(len(table['columns']) for table in info['tables'])}")
        
        print(f"\n生成的文件:")
        print(f"- database_comprehensive_report.html (综合报告)")
        print(f"- database_info.json (数据库信息)")
        
    except Exception as e:
        print(f"错误: {e}")
    finally:
        db_manager.close()

if __name__ == "__main__":
    main()
