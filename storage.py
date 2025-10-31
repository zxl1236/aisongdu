"""
Cloudinary 云存储集成模块

提供文件上传、下载和URL获取功能，用于替代本地文件存储。
"""

import os
import cloudinary
import cloudinary.uploader
import cloudinary.api
from cloudinary.utils import cloudinary_url
from dotenv import load_dotenv
import io

# 加载环境变量
load_dotenv()

# 配置 Cloudinary
def configure_cloudinary():
    """配置 Cloudinary 连接"""
    cloudinary_url_env = os.getenv('CLOUDINARY_URL')
    
    if cloudinary_url_env:
        # 如果设置了 CLOUDINARY_URL，Cloudinary 会自动解析
        # 格式：cloudinary://api_key:api_secret@cloud_name
        # Cloudinary SDK 会自动处理 CLOUDINARY_URL 环境变量
        pass  # Cloudinary 会自动从环境变量读取
    else:
        # 分别设置各个参数
        cloudinary.config(
            cloud_name=os.getenv('CLOUDINARY_CLOUD_NAME', ''),
            api_key=os.getenv('CLOUDINARY_API_KEY', ''),
            api_secret=os.getenv('CLOUDINARY_API_SECRET', '')
        )

# 初始化配置
configure_cloudinary()


def upload_to_cloudinary(file_bytes, folder='audio', filename=None, resource_type='auto'):
    """
    上传文件到 Cloudinary
    
    Args:
        file_bytes: 文件的字节数据
        folder: 存储文件夹路径（默认 'audio'）
        filename: 文件名（可选，如果不提供会自动生成）
        resource_type: 资源类型（'auto', 'image', 'video', 'raw'）
                      对于音频文件，使用 'raw' 或 'video'
    
    Returns:
        字典，包含：
        - public_id: Cloudinary 中的文件标识符
        - url: 文件的完整 URL
        - secure_url: HTTPS URL
        - format: 文件格式
        - bytes: 文件大小（字节）
    """
    try:
        # 创建上传选项
        upload_options = {
            'folder': folder,
            'resource_type': resource_type,
        }
        
        # 如果提供了文件名，设置 public_id（不包含扩展名）
        if filename:
            # 移除扩展名作为 public_id
            name_without_ext = os.path.splitext(filename)[0]
            upload_options['public_id'] = name_without_ext
        
        # 上传文件
        result = cloudinary.uploader.upload(
            file_bytes,
            **upload_options
        )
        
        return {
            'public_id': result.get('public_id'),
            'url': result.get('url'),
            'secure_url': result.get('secure_url'),
            'format': result.get('format'),
            'bytes': result.get('bytes'),
            'created_at': result.get('created_at'),
            'path': f"{folder}/{result.get('public_id')}.{result.get('format')}" if folder else f"{result.get('public_id')}.{result.get('format')}"
        }
    except Exception as e:
        print(f"Cloudinary 上传错误: {e}")
        return None


def get_cloudinary_url(public_id, folder='audio', format=None, resource_type='raw'):
    """
    获取 Cloudinary 文件的访问 URL
    
    Args:
        public_id: Cloudinary 中的文件标识符
        folder: 文件所在的文件夹
        format: 文件格式（可选）
        resource_type: 资源类型（'auto', 'image', 'video', 'raw'）
    
    Returns:
        文件的 URL（HTTPS）
    """
    try:
        # 构建完整的 public_id（包含文件夹路径）
        full_public_id = f"{folder}/{public_id}" if folder else public_id
        
        # 生成 URL
        url, options = cloudinary_url(
            full_public_id,
            format=format,
            resource_type=resource_type,
            secure=True
        )
        
        return url
    except Exception as e:
        print(f"获取 Cloudinary URL 错误: {e}")
        return None


def download_from_cloudinary(public_id, folder='audio', format=None, resource_type='raw'):
    """
    从 Cloudinary 下载文件
    
    Args:
        public_id: Cloudinary 中的文件标识符
        folder: 文件所在的文件夹
        format: 文件格式（可选）
        resource_type: 资源类型
    
    Returns:
        文件的字节数据，如果失败返回 None
    """
    try:
        import requests
        
        # 获取文件的 URL
        url = get_cloudinary_url(public_id, folder, format, resource_type)
        
        if not url:
            return None
        
        # 下载文件
        response = requests.get(url)
        response.raise_for_status()
        
        return response.content
    except Exception as e:
        print(f"从 Cloudinary 下载文件错误: {e}")
        return None


def delete_from_cloudinary(public_id, folder='audio', resource_type='raw'):
    """
    从 Cloudinary 删除文件
    
    Args:
        public_id: Cloudinary 中的文件标识符
        folder: 文件所在的文件夹
        resource_type: 资源类型
    
    Returns:
        是否删除成功
    """
    try:
        # 构建完整的 public_id
        full_public_id = f"{folder}/{public_id}" if folder else public_id
        
        result = cloudinary.uploader.destroy(
            full_public_id,
            resource_type=resource_type
        )
        
        return result.get('result') == 'ok'
    except Exception as e:
        print(f"从 Cloudinary 删除文件错误: {e}")
        return False


def is_cloudinary_configured():
    """
    检查 Cloudinary 是否已正确配置
    
    Returns:
        bool: 如果已配置返回 True，否则返回 False
    """
    cloud_name = os.getenv('CLOUDINARY_CLOUD_NAME') or cloudinary.config().cloud_name
    api_key = os.getenv('CLOUDINARY_API_KEY') or cloudinary.config().api_key
    api_secret = os.getenv('CLOUDINARY_API_SECRET') or cloudinary.config().api_secret
    
    return bool(cloud_name and api_key and api_secret)

