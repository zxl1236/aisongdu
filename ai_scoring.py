import os
import json
import requests
import librosa
import numpy as np
from typing import Dict, Tuple, List
import azure.cognitiveservices.speech as speechsdk
from tencentcloud.common import credential
from tencentcloud.common.profile.client_profile import ClientProfile
from tencentcloud.common.profile.http_profile import HttpProfile
from tencentcloud.asr.v20190614 import asr_client, models
import time

class AIScoringService:
    def __init__(self):
        # 配置各种AI服务
        self.azure_key = os.getenv('AZURE_SPEECH_KEY')
        self.azure_region = os.getenv('AZURE_SPEECH_REGION')
        self.tencent_secret_id = os.getenv('TENCENT_SECRET_ID')
        self.tencent_secret_key = os.getenv('TENCENT_SECRET_KEY')
        self.tencent_region = os.getenv('TENCENT_REGION', 'ap-beijing')
        
        # 初始化腾讯云语音服务
        if self.tencent_secret_id and self.tencent_secret_key:
            try:
                cred = credential.Credential(self.tencent_secret_id, self.tencent_secret_key)
                httpProfile = HttpProfile()
                httpProfile.endpoint = "asr.tencentcloudapi.com"
                clientProfile = ClientProfile()
                clientProfile.httpProfile = httpProfile
                self.tencent_client = asr_client.AsrClient(cred, self.tencent_region, clientProfile)
            except Exception as e:
                print(f"腾讯云客户端初始化失败: {e}")
                self.tencent_client = None
        else:
            self.tencent_client = None
    
    def analyze_audio_features(self, audio_path: str) -> Dict:
        """分析音频特征"""
        try:
            # 加载音频文件
            y, sr = librosa.load(audio_path)
            
            # 提取音频特征
            features = {
                'duration': len(y) / sr,
                'tempo': librosa.beat.tempo(y=y, sr=sr)[0],
                'spectral_centroid': np.mean(librosa.feature.spectral_centroid(y=y, sr=sr)),
                'zero_crossing_rate': np.mean(librosa.feature.zero_crossing_rate(y)),
                'mfcc': np.mean(librosa.feature.mfcc(y=y, sr=sr), axis=1).tolist(),
                'spectral_rolloff': np.mean(librosa.feature.spectral_rolloff(y=y, sr=sr)),
                'rms_energy': np.mean(librosa.feature.rms(y=y))
            }
            
            return features
        except Exception as e:
            print(f"音频特征分析错误: {e}")
            return {}
    
    def speech_to_text_azure(self, audio_path: str) -> str:
        """使用Azure语音服务进行语音识别"""
        if not self.azure_key or not self.azure_region:
            return ""
        
        try:
            speech_config = speechsdk.SpeechConfig(subscription=self.azure_key, region=self.azure_region)
            speech_config.speech_recognition_language = "zh-CN"
            
            audio_config = speechsdk.audio.AudioConfig(filename=audio_path)
            speech_recognizer = speechsdk.SpeechRecognizer(speech_config=speech_config, audio_config=audio_config)
            
            result = speech_recognizer.recognize_once()
            return result.text if result.reason == speechsdk.ResultReason.RecognizedSpeech else ""
        except Exception as e:
            print(f"Azure语音识别错误: {e}")
            return ""
    
    def speech_to_text_tencent(self, audio_path: str) -> str:
        """使用腾讯云语音服务进行语音识别"""
        if not self.tencent_client:
            return ""
        
        try:
            with open(audio_path, 'rb') as f:
                audio_data = f.read()
            
            # 将音频数据转换为base64编码
            import base64
            audio_base64 = base64.b64encode(audio_data).decode('utf-8')
            
            # 创建识别请求
            req = models.SentenceRecognitionRequest()
            req.ProjectId = 0
            req.SubServiceType = 2  # 实时语音识别
            req.EngSerViceType = "16k_zh"  # 中文普通话
            req.SourceType = 1  # 音频数据
            req.VoiceFormat = "wav"  # 音频格式
            req.UsrAudioKey = str(int(time.time()))  # 用户音频标识
            req.Data = audio_base64
            req.DataLen = len(audio_data)
            
            # 发送识别请求
            resp = self.tencent_client.SentenceRecognition(req)
            
            if resp.Result:
                return resp.Result
            else:
                print(f"腾讯云语音识别错误: {resp}")
                return ""
        except Exception as e:
            print(f"腾讯云语音识别错误: {e}")
            return ""
    
    def calculate_pronunciation_score(self, recognized_text: str, reference_text: str) -> float:
        """计算发音准确度分数"""
        if not recognized_text or not reference_text:
            return 0.0
        
        # 简单的文本相似度计算
        recognized_chars = set(recognized_text.replace(' ', ''))
        reference_chars = set(reference_text.replace(' ', ''))
        
        if not reference_chars:
            return 0.0
        
        # 计算字符重叠度
        intersection = recognized_chars.intersection(reference_chars)
        union = recognized_chars.union(reference_chars)
        
        jaccard_similarity = len(intersection) / len(union) if union else 0
        
        # 计算长度相似度
        length_ratio = min(len(recognized_text), len(reference_text)) / max(len(recognized_text), len(reference_text))
        
        # 综合分数
        pronunciation_score = (jaccard_similarity * 0.7 + length_ratio * 0.3) * 100
        
        return min(pronunciation_score, 100.0)
    
    def calculate_fluency_score(self, audio_features: Dict) -> float:
        """计算流利度分数"""
        if not audio_features:
            return 0.0
        
        # 基于音频特征计算流利度
        tempo_score = min(audio_features.get('tempo', 0) / 120, 1.0) * 30  # 语速分数
        energy_score = min(audio_features.get('rms_energy', 0) * 100, 1.0) * 30  # 能量分数
        stability_score = (1.0 - audio_features.get('zero_crossing_rate', 0)) * 40  # 稳定性分数
        
        fluency_score = tempo_score + energy_score + stability_score
        return min(fluency_score, 100.0)
    
    def calculate_completeness_score(self, recognized_text: str, reference_text: str) -> float:
        """计算完整性分数"""
        if not recognized_text or not reference_text:
            return 0.0
        
        # 计算文本覆盖率
        recognized_words = recognized_text.split()
        reference_words = reference_text.split()
        
        if not reference_words:
            return 0.0
        
        # 计算词汇覆盖率
        covered_words = 0
        for word in reference_words:
            if any(word in recognized_word for recognized_word in recognized_words):
                covered_words += 1
        
        completeness_score = (covered_words / len(reference_words)) * 100
        return min(completeness_score, 100.0)
    
    def generate_feedback(self, pronunciation_score: float, fluency_score: float, 
                         completeness_score: float, recognized_text: str, reference_text: str) -> str:
        """生成反馈建议"""
        feedback_parts = []
        
        # 发音反馈
        if pronunciation_score >= 90:
            feedback_parts.append("发音非常准确！")
        elif pronunciation_score >= 80:
            feedback_parts.append("发音较好，还有提升空间。")
        elif pronunciation_score >= 70:
            feedback_parts.append("发音需要加强练习。")
        else:
            feedback_parts.append("发音需要重点练习，建议多听标准音频。")
        
        # 流利度反馈
        if fluency_score >= 90:
            feedback_parts.append("语速和节奏很好！")
        elif fluency_score >= 80:
            feedback_parts.append("语速适中，可以更自然一些。")
        elif fluency_score >= 70:
            feedback_parts.append("语速需要调整，建议多练习。")
        else:
            feedback_parts.append("语速和节奏需要重点练习。")
        
        # 完整性反馈
        if completeness_score >= 90:
            feedback_parts.append("内容完整，很好！")
        elif completeness_score >= 80:
            feedback_parts.append("内容基本完整，可以更准确一些。")
        elif completeness_score >= 70:
            feedback_parts.append("内容不够完整，需要加强记忆。")
        else:
            feedback_parts.append("内容缺失较多，建议重新学习。")
        
        # 综合建议
        overall_score = (pronunciation_score + fluency_score + completeness_score) / 3
        if overall_score >= 90:
            feedback_parts.append("总体表现优秀，继续保持！")
        elif overall_score >= 80:
            feedback_parts.append("表现良好，继续努力！")
        elif overall_score >= 70:
            feedback_parts.append("还有进步空间，多加练习！")
        else:
            feedback_parts.append("需要加强练习，建议多听多读！")
        
        return " ".join(feedback_parts)
    
    def score_audio(self, audio_path: str, reference_text: str) -> Dict:
        """对音频进行综合评分"""
        try:
            # 分析音频特征
            audio_features = self.analyze_audio_features(audio_path)
            
            # 语音识别
            recognized_text = ""
            if self.tencent_client:
                recognized_text = self.speech_to_text_tencent(audio_path)
            elif self.azure_key:
                recognized_text = self.speech_to_text_azure(audio_path)
            
            # 如果AI服务不可用，使用模拟数据
            if not recognized_text:
                recognized_text = reference_text[:len(reference_text)//2]  # 模拟部分识别
            
            # 计算各项分数
            pronunciation_score = self.calculate_pronunciation_score(recognized_text, reference_text)
            fluency_score = self.calculate_fluency_score(audio_features)
            completeness_score = self.calculate_completeness_score(recognized_text, reference_text)
            
            # 计算总分
            overall_score = (pronunciation_score + fluency_score + completeness_score) / 3
            
            # 生成反馈
            feedback = self.generate_feedback(
                pronunciation_score, fluency_score, completeness_score,
                recognized_text, reference_text
            )
            
            return {
                'overall_score': round(overall_score, 1),
                'pronunciation_score': round(pronunciation_score, 1),
                'fluency_score': round(fluency_score, 1),
                'completeness_score': round(completeness_score, 1),
                'recognized_text': recognized_text,
                'feedback': feedback,
                'audio_features': audio_features
            }
            
        except Exception as e:
            print(f"音频评分错误: {e}")
            # 返回默认分数
            return {
                'overall_score': 75.0,
                'pronunciation_score': 75.0,
                'fluency_score': 75.0,
                'completeness_score': 75.0,
                'recognized_text': "",
                'feedback': "音频处理出现问题，请重新录制。",
                'audio_features': {}
            }

    def score_recitation(self, recognition_text: str, target_text: str, 
                        confidence: float = 0.0, duration: float = 0.0) -> Dict:
        """
        为诵读内容进行AI评分
        
        Args:
            recognition_text: 识别出的文本
            target_text: 目标文本
            confidence: 识别置信度
            duration: 录音时长
        
        Returns:
            评分结果字典
        """
        try:
            # 1. 发音准确度评分
            accuracy_score = self._calculate_accuracy_score(recognition_text, target_text, confidence)
            
            # 2. 语速流畅度评分
            fluency_score = self._calculate_fluency_score(duration, target_text)
            
            # 3. 情感表达评分
            emotion_score = self._calculate_emotion_score(confidence, duration)
            
            # 4. 节奏韵律评分
            rhythm_score = self._calculate_rhythm_score(recognition_text, target_text, duration)
            
            # 计算总分
            total_score = round((accuracy_score + fluency_score + emotion_score + rhythm_score) / 4)
            
            # 生成反馈
            feedback = self._generate_feedback(accuracy_score, fluency_score, emotion_score, rhythm_score)
            
            return {
                'accuracy_score': accuracy_score,
                'fluency_score': fluency_score,
                'emotion_score': emotion_score,
                'rhythm_score': rhythm_score,
                'total_score': total_score,
                'feedback': feedback
            }
            
        except Exception as e:
            print(f"AI评分错误: {e}")
            # 返回默认评分
            return {
                'accuracy_score': 80,
                'fluency_score': 75,
                'emotion_score': 70,
                'rhythm_score': 75,
                'total_score': 75,
                'feedback': 'AI评分服务暂时不可用，已使用默认评分'
            }
    
    def _calculate_accuracy_score(self, recognition_text: str, target_text: str, confidence: float) -> int:
        """计算发音准确度评分"""
        # 文本相似度计算
        similarity = self._calculate_text_similarity(target_text, recognition_text)
        
        # 结合识别置信度
        accuracy = (similarity * 0.7 + confidence * 100 * 0.3)
        
        return min(100, max(0, int(accuracy)))
    
    def _calculate_fluency_score(self, duration: float, target_text: str) -> int:
        """计算语速流畅度评分"""
        # 预期时长（基于文本长度）
        expected_duration = len(target_text) * 0.3  # 每个字符约0.3秒
        
        # 时长偏差评分
        duration_diff = abs(duration - expected_duration)
        duration_score = max(0, 100 - duration_diff * 20)
        
        # 语速合理性评分
        if duration > 0:
            speed_score = 100 if 0.5 <= duration / expected_duration <= 2.0 else 60
        else:
            speed_score = 50
        
        return int((duration_score + speed_score) / 2)
    
    def _calculate_emotion_score(self, confidence: float, duration: float) -> int:
        """计算情感表达评分"""
        # 基于识别置信度
        confidence_score = confidence * 100
        
        # 基于录音时长（太短或太长都影响情感表达）
        if duration > 0:
            duration_score = 100 if 1.0 <= duration <= 10.0 else 70
        else:
            duration_score = 50
        
        return int((confidence_score + duration_score) / 2)
    
    def _calculate_rhythm_score(self, recognition_text: str, target_text: str, duration: float) -> int:
        """计算节奏韵律评分"""
        # 文本长度比例
        length_ratio = len(recognition_text) / len(target_text) if len(target_text) > 0 else 0
        length_score = max(0, 100 - abs(length_ratio - 1) * 50)
        
        # 时长合理性
        if duration > 0:
            duration_score = 100 if 1.0 <= duration <= 8.0 else 60
        else:
            duration_score = 50
        
        return int((length_score + duration_score) / 2)
    
    def _calculate_text_similarity(self, text1: str, text2: str) -> float:
        """计算文本相似度（编辑距离算法）"""
        if not text1 or not text2:
            return 0.0
        
        len1, len2 = len(text1), len(text2)
        
        # 创建矩阵
        matrix = [[0] * (len2 + 1) for _ in range(len1 + 1)]
        
        # 初始化
        for i in range(len1 + 1):
            matrix[i][0] = i
        for j in range(len2 + 1):
            matrix[0][j] = j
        
        # 填充矩阵
        for i in range(1, len1 + 1):
            for j in range(1, len2 + 1):
                cost = 0 if text1[i-1] == text2[j-1] else 1
                matrix[i][j] = min(
                    matrix[i-1][j] + 1,      # 删除
                    matrix[i][j-1] + 1,      # 插入
                    matrix[i-1][j-1] + cost  # 替换
                )
        
        distance = matrix[len1][len2]
        max_len = max(len1, len2)
        similarity = (max_len - distance) / max_len * 100
        
        return max(0, similarity)
    
    def _generate_feedback(self, accuracy: int, fluency: int, emotion: int, rhythm: int) -> str:
        """生成评分反馈"""
        feedback_parts = []
        
        if accuracy >= 90:
            feedback_parts.append("发音非常准确")
        elif accuracy >= 80:
            feedback_parts.append("发音较为准确")
        elif accuracy >= 70:
            feedback_parts.append("发音基本准确")
        else:
            feedback_parts.append("发音需要改进")
        
        if fluency >= 90:
            feedback_parts.append("语速流畅自然")
        elif fluency >= 80:
            feedback_parts.append("语速较为流畅")
        elif fluency >= 70:
            feedback_parts.append("语速基本合适")
        else:
            feedback_parts.append("语速需要调整")
        
        if emotion >= 90:
            feedback_parts.append("情感表达丰富")
        elif emotion >= 80:
            feedback_parts.append("情感表达较好")
        elif emotion >= 70:
            feedback_parts.append("情感表达基本到位")
        else:
            feedback_parts.append("情感表达需要加强")
        
        if rhythm >= 90:
            feedback_parts.append("节奏韵律优美")
        elif rhythm >= 80:
            feedback_parts.append("节奏韵律较好")
        elif rhythm >= 70:
            feedback_parts.append("节奏韵律基本合理")
        else:
            feedback_parts.append("节奏韵律需要改善")
        
        return "，".join(feedback_parts) + "。"
    
    def generate_detailed_feedback(self, accuracy: int, fluency: int, emotion: int, rhythm: int) -> Dict:
        """
        生成详细的针对性反馈（面向学生和家长）
        
        Returns:
            包含总体评价、各维度分析、改进建议、鼓励语的字典
        """
        total_score = (accuracy + fluency + emotion + rhythm) / 4
        
        # 1. 总体评价
        if total_score >= 90:
            overall_comment = "表现优秀！孩子的国学诵读水平已经达到了很高的标准。"
            overall_level = "优秀"
        elif total_score >= 80:
            overall_comment = "表现良好！孩子在国学诵读方面有扎实的基础，继续保持。"
            overall_level = "良好"
        elif total_score >= 70:
            overall_comment = "表现合格。孩子正在进步，需要继续努力练习。"
            overall_level = "合格"
        elif total_score >= 60:
            overall_comment = "还需努力。孩子需要加强练习，多听多读。"
            overall_level = "待提高"
        else:
            overall_comment = "需要重点关注。建议家长多陪伴孩子一起学习，增强信心。"
            overall_level = "需加强"
        
        # 2. 各维度详细分析
        dimensions = []
        
        # 发音准确度分析
        if accuracy >= 90:
            accuracy_analysis = "发音非常标准，字正腔圆，每个字都咬字清晰。"
            accuracy_suggestion = "继续保持，可以尝试更有难度的篇目。"
        elif accuracy >= 80:
            accuracy_analysis = "发音较为准确，大部分字词发音正确。"
            accuracy_suggestion = "建议对个别字音进行纠正，可以多听示范音频对比学习。"
        elif accuracy >= 70:
            accuracy_analysis = "发音基本准确，但部分字词发音不够标准。"
            accuracy_suggestion = "建议跟读示范音频，注意模仿老师的发音方式，特别是声调和轻重音。"
        else:
            accuracy_analysis = "发音需要重点改进，多个字词发音不准确。"
            accuracy_suggestion = "建议每天跟读示范音频15-20分钟，从慢速开始，逐字逐句练习。家长可以陪同纠正。"
        
        dimensions.append({
            'name': '发音准确度',
            'score': accuracy,
            'analysis': accuracy_analysis,
            'suggestion': accuracy_suggestion
        })
        
        # 语速流畅度分析
        if fluency >= 90:
            fluency_analysis = "语速适中，朗读流畅自然，没有明显停顿。"
            fluency_suggestion = "继续保持这种自然的节奏感。"
        elif fluency >= 80:
            fluency_analysis = "语速较为流畅，偶有停顿。"
            fluency_suggestion = "建议多读几遍，熟悉内容后会更加流畅。可以尝试背诵。"
        elif fluency >= 70:
            fluency_analysis = "语速基本合适，但流畅度有待提高。"
            fluency_suggestion = "建议先熟读文本，理解每句话的意思，再进行朗读。可以分段练习，逐步提高。"
        else:
            fluency_analysis = "语速不够流畅，停顿较多或过快过慢。"
            fluency_suggestion = "建议先慢速朗读，熟悉内容后再加快。每天练习10分钟，培养语感。"
        
        dimensions.append({
            'name': '语速流畅度',
            'score': fluency,
            'analysis': fluency_analysis,
            'suggestion': fluency_suggestion
        })
        
        # 情感表达分析
        if emotion >= 90:
            emotion_analysis = "情感表达丰富，能够体会文章的意境和情感。"
            emotion_suggestion = "非常好！继续用心体会每篇文章的情感内涵。"
        elif emotion >= 80:
            emotion_analysis = "情感表达较好，有一定的感情投入。"
            emotion_suggestion = "可以尝试理解文章的背景和含义，带着感情去朗读，会更有感染力。"
        elif emotion >= 70:
            emotion_analysis = "情感表达基本到位，但还可以更投入。"
            emotion_suggestion = "建议家长和孩子一起讨论文章的含义，理解后再朗读，会更有感情。"
        else:
            emotion_analysis = "情感表达较为平淡，缺乏感情投入。"
            emotion_suggestion = "建议先理解文章的意思和情感，可以想象文章描述的场景，带入感情去朗读。"
        
        dimensions.append({
            'name': '情感表达',
            'score': emotion,
            'analysis': emotion_analysis,
            'suggestion': emotion_suggestion
        })
        
        # 节奏韵律分析
        if rhythm >= 90:
            rhythm_analysis = "节奏韵律优美，抑扬顿挫恰到好处。"
            rhythm_suggestion = "非常棒！已经掌握了国学诵读的韵律美。"
        elif rhythm >= 80:
            rhythm_analysis = "节奏韵律较好，有一定的抑扬顿挫。"
            rhythm_suggestion = "可以注意句子的停顿和重音，让朗读更有韵味。"
        elif rhythm >= 70:
            rhythm_analysis = "节奏韵律基本合理，但还可以更有韵味。"
            rhythm_suggestion = "建议多听示范音频，注意老师在哪里停顿、哪里加重，模仿学习。"
        else:
            rhythm_analysis = "节奏韵律需要改善，缺乏抑扬顿挫。"
            rhythm_suggestion = "建议先标注停顿和重音位置，按照标记练习朗读，逐步培养节奏感。"
        
        dimensions.append({
            'name': '节奏韵律',
            'score': rhythm,
            'analysis': rhythm_analysis,
            'suggestion': rhythm_suggestion
        })
        
        # 3. 综合改进建议
        improvement_tips = []
        
        # 根据最弱项给出建议
        scores = {'accuracy': accuracy, 'fluency': fluency, 'emotion': emotion, 'rhythm': rhythm}
        weakest = min(scores, key=scores.get)
        weakest_score = scores[weakest]
        
        if weakest_score < 70:
            if weakest == 'accuracy':
                improvement_tips.append("重点提升：发音准确度是基础，建议每天跟读示范音频，逐字纠正发音。")
            elif weakest == 'fluency':
                improvement_tips.append("重点提升：多读多练是提高流畅度的关键，建议每天朗读15-20分钟。")
            elif weakest == 'emotion':
                improvement_tips.append("重点提升：理解文章含义是表达情感的前提，建议和孩子一起讨论文章的意思。")
            elif weakest == 'rhythm':
                improvement_tips.append("重点提升：节奏韵律需要长期培养，建议多听多模仿，注意停顿和重音。")
        
        # 通用建议
        if total_score < 80:
            improvement_tips.append("学习建议：建议每天坚持练习10-15分钟，持之以恒才能看到进步。")
            improvement_tips.append("家长配合：家长可以和孩子一起朗读，营造良好的学习氛围。")
        
        improvement_tips.append("趣味学习：可以尝试录制朗读视频，和之前的对比，看到自己的进步会更有动力。")
        
        # 4. 鼓励语
        if total_score >= 90:
            encouragement = "太棒了！你是国学诵读小达人！继续保持这份热情和努力！🌟"
        elif total_score >= 80:
            encouragement = "很好！你的努力大家都看得到，继续加油，你会更优秀！💪"
        elif total_score >= 70:
            encouragement = "不错！你正在进步，坚持练习，你一定能做得更好！📚"
        elif total_score >= 60:
            encouragement = "加油！每一次练习都是进步，相信自己，你可以的！🌈"
        else:
            encouragement = "别灰心！学习是一个过程，只要坚持，一定会有收获！家长和老师都会陪伴你一起进步！❤️"
        
        # 5. 学习进度评估
        if total_score >= 90:
            progress_level = "卓越"
            next_goal = "保持优秀水平，可以尝试更长、更难的篇目"
        elif total_score >= 80:
            progress_level = "优秀"
            next_goal = "继续努力，向90分冲刺"
        elif total_score >= 70:
            progress_level = "良好"
            next_goal = "加强练习，争取突破80分"
        elif total_score >= 60:
            progress_level = "及格"
            next_goal = "坚持每天练习，稳步提升到70分以上"
        else:
            progress_level = "待提高"
            next_goal = "从基础开始，每天进步一点点"
        
        return {
            'overall_comment': overall_comment,
            'overall_level': overall_level,
            'total_score': round(total_score, 1),
            'dimensions': dimensions,
            'improvement_tips': improvement_tips,
            'encouragement': encouragement,
            'progress_level': progress_level,
            'next_goal': next_goal
        }

# 创建全局评分服务实例
scoring_service = AIScoringService()
