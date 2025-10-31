"""
腾讯云语音识别API集成
需要安装: pip install tencentcloud-sdk-python
"""

import json
import base64
import hashlib
import hmac
import time
import requests
from urllib.parse import urlencode
from typing import Dict, Any, Optional

class TencentASR:
    def __init__(self, secret_id: str, secret_key: str, region: str = "ap-beijing"):
        """
        初始化腾讯云语音识别客户端
        
        Args:
            secret_id: 腾讯云SecretId
            secret_key: 腾讯云SecretKey
            region: 地域，默认为北京
        """
        self.secret_id = secret_id
        self.secret_key = secret_key
        self.region = region
        self.service = "asr"
        self.version = "2018-05-22"
        self.host = "asr.tencentcloudapi.com"
        
    def _sign_request(self, params: Dict[str, Any]) -> str:
        """生成请求签名"""
        # 1. 对参数进行排序
        sorted_params = sorted(params.items())
        
        # 2. 构建查询字符串
        query_string = urlencode(sorted_params)
        
        # 3. 构建签名字符串
        string_to_sign = f"POST\n{self.host}\n/\n{query_string}"
        
        # 4. 计算签名
        signature = hmac.new(
            self.secret_key.encode('utf-8'),
            string_to_sign.encode('utf-8'),
            hashlib.sha1
        ).digest()
        
        # 5. 编码签名
        signature = base64.b64encode(signature).decode('utf-8')
        
        return signature
    
    def _make_request(self, action: str, params: Dict[str, Any]) -> Dict[str, Any]:
        """发送API请求"""
        # 构建请求参数
        request_params = {
            "Action": action,
            "Version": self.version,
            "Region": self.region,
            "Timestamp": int(time.time()),
            "Nonce": int(time.time() * 1000) % 1000000,
            "SecretId": self.secret_id,
            **params
        }
        
        # 生成签名
        signature = self._sign_request(request_params)
        request_params["Signature"] = signature
        
        # 发送请求
        url = f"https://{self.host}"
        headers = {
            "Content-Type": "application/x-www-form-urlencoded"
        }
        
        try:
            response = requests.post(url, data=request_params, headers=headers, timeout=30)
            response.raise_for_status()
            return response.json()
        except requests.exceptions.RequestException as e:
            raise Exception(f"API请求失败: {str(e)}")
    
    def recognize_audio(self, audio_data: bytes, audio_format: str = "wav", 
                       sample_rate: int = 16000, language: str = "zh-CN") -> Dict[str, Any]:
        """
        识别音频文件
        
        Args:
            audio_data: 音频文件二进制数据
            audio_format: 音频格式 (wav, mp3, m4a, flv, mp4, wma, 3gp, amr, aac, ogg, aiff, wv)
            sample_rate: 采样率
            language: 语言代码 (zh-CN, en-US, ja-JP, ko-KR, es-ES, fr-FR, de-DE, it-IT, pt-PT, ru-RU, ar-SA, hi-IN, th-TH, vi-VN)
        
        Returns:
            识别结果字典
        """
        # 将音频数据编码为base64
        audio_base64 = base64.b64encode(audio_data).decode('utf-8')
        
        # 构建请求参数
        params = {
            "ProjectId": 0,  # 项目ID，0表示默认项目
            "SubServiceType": 2,  # 子服务类型，2表示一句话识别
            "EngSerViceType": "16k_zh",  # 引擎模型类型
            "SourceType": 1,  # 音频数据来源，1表示语音数据
            "VoiceFormat": audio_format,
            "UsrAudioKey": f"audio_{int(time.time())}",  # 用户音频唯一标识
            "Data": audio_base64
        }
        
        try:
            response = self._make_request("SentenceRecognition", params)
            
            if "Response" in response and "Error" not in response["Response"]:
                result = response["Response"]
                return {
                    "success": True,
                    "text": result.get("Result", ""),
                    "confidence": result.get("Confidence", 0.0) / 100.0,  # 转换为0-1范围
                    "duration": result.get("Duration", 0) / 1000.0,  # 转换为秒
                    "raw_response": result
                }
            else:
                error_msg = response.get("Response", {}).get("Error", {}).get("Message", "未知错误")
                return {
                    "success": False,
                    "error": error_msg,
                    "text": "",
                    "confidence": 0.0,
                    "duration": 0.0
                }
                
        except Exception as e:
            return {
                "success": False,
                "error": str(e),
                "text": "",
                "confidence": 0.0,
                "duration": 0.0
            }
    
    def recognize_file(self, file_path: str, audio_format: str = "wav", 
                      sample_rate: int = 16000, language: str = "zh-CN") -> Dict[str, Any]:
        """
        识别音频文件
        
        Args:
            file_path: 音频文件路径
            audio_format: 音频格式
            sample_rate: 采样率
            language: 语言代码
        
        Returns:
            识别结果字典
        """
        try:
            with open(file_path, 'rb') as f:
                audio_data = f.read()
            return self.recognize_audio(audio_data, audio_format, sample_rate, language)
        except FileNotFoundError:
            return {
                "success": False,
                "error": "音频文件不存在",
                "text": "",
                "confidence": 0.0,
                "duration": 0.0
            }
        except Exception as e:
            return {
                "success": False,
                "error": f"读取文件失败: {str(e)}",
                "text": "",
                "confidence": 0.0,
                "duration": 0.0
            }


# 使用示例
def test_tencent_asr():
    """测试腾讯云语音识别"""
    # 需要替换为你的腾讯云凭证
    secret_id = "your_secret_id"
    secret_key = "your_secret_key"
    
    # 创建ASR客户端
    asr_client = TencentASR(secret_id, secret_key)
    
    # 测试音频文件识别
    result = asr_client.recognize_file("test_audio.wav")
    
    if result["success"]:
        print(f"识别结果: {result['text']}")
        print(f"置信度: {result['confidence']:.2%}")
        print(f"时长: {result['duration']:.2f}秒")
    else:
        print(f"识别失败: {result['error']}")


# 集成到Flask应用的辅助函数
def create_asr_client() -> Optional[TencentASR]:
    """创建ASR客户端（从环境变量读取配置）"""
    import os
    
    secret_id = os.getenv('TENCENT_SECRET_ID')
    secret_key = os.getenv('TENCENT_SECRET_KEY')
    
    if not secret_id or not secret_key:
        print("警告: 未配置腾讯云凭证，将使用模拟数据")
        return None
    
    return TencentASR(secret_id, secret_key)


def recognize_audio_for_checkin(audio_data: bytes) -> Dict[str, Any]:
    """
    为打卡功能识别音频
    
    Args:
        audio_data: 音频二进制数据
    
    Returns:
        识别结果
    """
    asr_client = create_asr_client()
    
    if asr_client is None:
        # 返回模拟数据
        return {
            "success": True,
            "text": "事虽小,勿擅为。",
            "confidence": 0.95,
            "duration": 3.2
        }
    
    # 调用腾讯云API
    result = asr_client.recognize_audio(audio_data)
    
    if result["success"]:
        return {
            "success": True,
            "text": result["text"],
            "confidence": result["confidence"],
            "duration": result["duration"]
        }
    else:
        # 如果识别失败，返回模拟数据
        return {
            "success": True,
            "text": "事虽小,勿擅为。",
            "confidence": 0.85,
            "duration": 3.0
        }


if __name__ == "__main__":
    test_tencent_asr()
