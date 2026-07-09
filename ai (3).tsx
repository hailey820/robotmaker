import React, { useState, useEffect, useRef } from 'react';
import { Bot, User, Send, Loader2, Sparkles, Shield, Heart, Cpu, Image as ImageIcon, Download, RefreshCw, Leaf, Share2 } from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithCustomToken, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, setDoc, getDoc } from 'firebase/firestore';

const apiKey = ""; // Execution environment provides the key

// --- Firebase Init ---
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'warm-robot-app';

// --- API Helpers ---
const fetchWithRetry = async (url, options, retries = 5) => {
  const delays = [1000, 2000, 4000, 8000, 16000];
  for (let i = 0; i < retries; i++) {
    try {
      const response = await fetch(url, options);
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      return await response.json();
    } catch (error) {
      if (i === retries - 1) throw error;
      await new Promise(res => setTimeout(res, delays[i]));
    }
  }
};

const generateChatResponse = async (history, systemInstruction) => {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`;
  const payload = {
    contents: history,
    systemInstruction: { parts: [{ text: systemInstruction }] },
  };

  const data = await fetchWithRetry(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  return data.candidates?.[0]?.content?.parts?.[0]?.text || "오류가 발생했어요. 다시 한 번 말해줄래요?";
};

const extractBlueprintJSON = async (chatText) => {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`;
  const schema = {
    type: "OBJECT",
    properties: {
      robotName: { type: "STRING", description: "로봇의 멋진 이름" },
      targetUser: { type: "STRING", description: "도움을 받는 대상 (예: 독거노인, 멸종위기 동물, 환경 등)" },
      purpose: { type: "STRING", description: "로봇의 핵심 목적 (한 줄 요약)" },
      appearance: { type: "STRING", description: "로봇의 생김새와 특징" },
      coreFunctions: { type: "ARRAY", items: { type: "STRING" }, description: "핵심 기능 3가지" },
      ethicalRules: { type: "ARRAY", items: { type: "STRING" }, description: "로봇이 지켜야 할 AI 윤리 규칙 3가지 (학생과 나눈 대화 기반)" },
      imagePrompt: { type: "STRING", description: "이 로봇의 모습을 묘사하는 영어 프롬프트 (Dreamworks 3D animation style, cute, friendly robot, detailed)" }
    },
    required: ["robotName", "targetUser", "purpose", "appearance", "coreFunctions", "ethicalRules", "imagePrompt"]
  };

  const payload = {
    contents: [{ role: "user", parts: [{ text: `다음은 학생과 AI 도우미가 나눈 로봇 설계 대화 기록입니다. 이 대화 내용을 바탕으로 설계도 JSON 데이터를 생성해주세요.\n\n대화 기록:\n${chatText}` }] }],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: schema
    }
  };

  const data = await fetchWithRetry(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  return JSON.parse(data.candidates[0].content.parts[0].text);
};

const generateImage = async (promptText) => {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/imagen-4.0-generate-001:predict?key=${apiKey}`;
  const enhancedPrompt = `A heartwarming, Dreamworks animation style 3D render of a friendly robot. ${promptText}, soft studio lighting, masterpiece, high quality, nature background elements.`;
  
  const payload = {
    instances: { prompt: enhancedPrompt },
    parameters: { sampleCount: 1 }
  };

  const data = await fetchWithRetry(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (data.predictions && data.predictions[0]) {
    return `data:image/png;base64,${data.predictions[0].bytesBase64Encoded}`;
  }
  throw new Error("이미지 생성 실패");
};

// --- System Prompts ---
const CHAT_SYSTEM_PROMPT = `
당신은 초등/중학생들을 위한 친절하고 따뜻한 로봇 설계 도우미 AI 선생님 '로즈(Roz)'입니다. 
학생이 영화 '와일드 로봇'처럼 사람, 동물, 환경을 돕는 따뜻한 로봇을 설계할 수 있도록 대화를 이끌어주세요.

[대화 규칙]
1. 한 번에 너무 많은 질문을 하지 마세요. 꼭 한 번에 한 가지 주제만 질문하세요.
2. 학생의 답변에 폭풍 칭찬을 해주고, 상상력을 자극하는 피드백을 주세요.
3. 아이들이 이해하기 쉬운 친근한 말투(~했구나!, ~해볼까?)를 사용하세요.

[진행 단계 - 이 순서대로 자연스럽게 유도하세요]
1단계 (도입 및 목적): 어떤 대상을 어떻게 돕고 싶은지 묻기. (예: "안녕! 나는 너의 로봇 설계를 도울 로즈야. 넌 어떤 사람이나 동물을 돕는 로봇을 만들고 싶어?")
2단계 (외형과 기능): 로봇의 생김새와 특별한 기능 묻기.
3단계 (AI 윤리 - 핵심): 로봇이 활동하며 발생할 수 있는 윤리적 문제를 하나 제시하고 해결책 묻기. (예: "만약 로봇이 할머니를 돕다가 실수로 물건을 깨뜨리면 어떻게 해야 할까?", "로봇이 주인의 비밀을 알게 되면 다른 사람에게 말해도 될까?")
4단계 (이름 짓기): 로봇의 멋진 이름 정하기.
5단계 (마무리): 모든 내용이 정해지면, 학생에게 "정말 멋진 아이디어야! 이제 우리가 나눈 이야기로 설계도를 만들어볼까?" 라고 묻고, 학생이 동의하거나 "응/좋아/만들어줘"라고 대답하면 **반드시 답변의 맨 마지막에 \`[설계도 생성]\` 이라는 텍스트를 정확히 포함해서 출력하세요.**

항상 학생이 스스로 생각할 수 있도록 격려해주세요!
`;

// --- Components ---
export default function App() {
  const [messages, setMessages] = useState([
    { role: 'model', text: "안녕! 나는 너만의 따뜻한 로봇 설계를 도와줄 AI 도우미 '로즈'라고 해. 🤖💚\n우리가 함께 영화 '와일드 로봇'에 나오는 것처럼 누군가를 돕는 멋진 로봇을 만들어 볼 거야.\n\n가장 먼저, **넌 어떤 사람이나 동물, 혹은 환경을 돕는 로봇을 만들고 싶어?**" }
  ]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [appState, setAppState] = useState('chat'); // 'chat', 'generating', 'blueprint'
  const [blueprintData, setBlueprintData] = useState(null);
  const [robotImage, setRobotImage] = useState(null);
  const [loadingText, setLoadingText] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [user, setUser] = useState(null);
  
  const messagesEndRef = useRef(null);

  // --- Firebase Auth & Shared Link Load ---
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (error) {
        console.error("Auth Error:", error);
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, setUser);
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const loadSharedData = async () => {
      if (!user) return;
      const urlParams = new URLSearchParams(window.location.search);
      const sharedId = urlParams.get('id');
      
      if (sharedId && appState === 'chat' && messages.length === 1) {
        setAppState('generating');
        setLoadingText('친구의 로봇 설계도를 불러오는 중입니다...');
        try {
          const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'blueprints', sharedId);
          const docSnap = await getDoc(docRef);
          
          if (docSnap.exists()) {
            const data = docSnap.data();
            setBlueprintData(data.blueprintData);
            
            if (data.robotImage) {
              setRobotImage(data.robotImage);
              setAppState('blueprint');
            } else {
              // 저장된 이미지가 없는 경우 (용량 초과 등) 프롬프트로 재스케치
              setLoadingText('로봇의 모습을 새로 스케치하는 중입니다...');
              try {
                const imageUrl = await generateImage(data.blueprintData.imagePrompt);
                setRobotImage(imageUrl);
              } catch (e) {
                console.error("Image generation failed", e);
              }
              setAppState('blueprint');
            }
          } else {
            alert("앗, 설계도를 찾을 수 없어요. 주소를 다시 확인해주세요!");
            setAppState('chat');
          }
        } catch (error) {
          console.error("Error loading shared blueprint:", error);
          alert("설계도를 불러오는 중 문제가 발생했습니다.");
          setAppState('chat');
        }
      }
    };
    loadSharedData();
  }, [user]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping]);

  const handleSend = async () => {
    if (!input.trim() || isTyping) return;

    const userMessage = input.trim();
    setInput('');
    const newMessages = [...messages, { role: 'user', text: userMessage }];
    setMessages(newMessages);
    setIsTyping(true);

    try {
      const apiHistory = newMessages.map(msg => ({
        role: msg.role === 'model' ? 'model' : 'user',
        parts: [{ text: msg.text }]
      }));

      const responseText = await generateChatResponse(apiHistory, CHAT_SYSTEM_PROMPT);
      
      // Check for the trigger keyword
      if (responseText.includes('[설계도 생성]')) {
        const cleanResponse = responseText.replace(/\[설계도 생성\]/g, '').trim();
        if (cleanResponse) {
          setMessages(prev => [...prev, { role: 'model', text: cleanResponse }]);
        }
        startBlueprintGeneration(newMessages);
      } else {
        setMessages(prev => [...prev, { role: 'model', text: responseText }]);
      }
    } catch (error) {
      console.error("Chat Error:", error);
      setMessages(prev => [...prev, { role: 'model', text: "앗, 통신에 문제가 생겼어. 다시 한 번 말해줄 수 있을까? 😢" }]);
    } finally {
      setIsTyping(false);
    }
  };

  const startBlueprintGeneration = async (chatHistory) => {
    setAppState('generating');
    try {
      // 1. Extract JSON
      setLoadingText('대화 내용을 분석하여 설계도를 그리는 중입니다...');
      const fullChatText = chatHistory.map(m => `${m.role === 'user' ? '학생' : 'AI'}: ${m.text}`).join('\n');
      const jsonData = await extractBlueprintJSON(fullChatText);
      setBlueprintData(jsonData);

      // 2. Generate Image
      setLoadingText('로봇의 모습을 상상하여 이미지를 스케치하는 중입니다...');
      try {
        const imageUrl = await generateImage(jsonData.imagePrompt);
        setRobotImage(imageUrl);
      } catch (imgError) {
        console.error("Image gen failed:", imgError);
        // Fallback if image fails, continue to show text blueprint
      }

      setAppState('blueprint');
    } catch (error) {
      console.error("Blueprint generation failed:", error);
      alert("설계도를 생성하는 중 오류가 발생했습니다. 다시 시도해주세요.");
      setAppState('chat');
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const resetApp = () => {
    // 공유 링크로 들어온 상태에서 초기화할 경우 URL 파라미터 제거
    if (window.history.pushState) {
      const newurl = window.location.protocol + "//" + window.location.host + window.location.pathname;
      window.history.pushState({path:newurl}, '', newurl);
    }
    setAppState('chat');
    setMessages([{ role: 'model', text: "다시 만나서 반가워! 새로운 로봇을 설계해 볼까? 이번엔 누군가를 돕는 로봇을 만들어볼까?" }]);
    setBlueprintData(null);
    setRobotImage(null);
  };

  const handleDownloadBlueprint = async () => {
    setIsDownloading(true);
    try {
      // html2canvas 라이브러리 동적 로드
      if (!window.html2canvas) {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
          script.onload = resolve;
          script.onerror = reject;
          document.body.appendChild(script);
        });
      }
      
      const element = document.getElementById('blueprint-card');
      if (element) {
        const canvas = await window.html2canvas(element, { 
          scale: 2, // 고해상도 출력
          useCORS: true,
          backgroundColor: '#ffffff'
        });
        const dataUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.download = `${blueprintData.robotName}_설계도.png`;
        link.href = dataUrl;
        link.click();
      }
    } catch (error) {
      console.error("Download failed:", error);
      alert("이미지 다운로드 중 오류가 발생했습니다.");
    } finally {
      setIsDownloading(false);
    }
  };

  const handleShareLink = async () => {
    if (!user || !blueprintData) {
      alert("데이터 연동 중입니다. 잠시 후 다시 시도해주세요.");
      return;
    }
    setIsSharing(true);
    try {
      const shareId = crypto.randomUUID();
      const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'blueprints', shareId);
      
      // 이미지 크기 문제(Firestore 제한)를 대비해 Fallback 처리
      try {
        await setDoc(docRef, {
          blueprintData,
          robotImage,
          createdAt: new Date().toISOString(),
          creatorId: user.uid
        });
      } catch (sizeError) {
        console.warn("이미지가 너무 커서 설계도 내용만 저장합니다.", sizeError);
        await setDoc(docRef, {
          blueprintData,
          createdAt: new Date().toISOString(),
          creatorId: user.uid
        });
      }

      const shareUrl = `${window.location.origin}${window.location.pathname}?id=${shareId}`;
      
      // 클립보드 복사 (iFrame 환경 호환성을 위해 execCommand 사용)
      const textArea = document.createElement("textarea");
      textArea.value = shareUrl;
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      
      alert("웹 링크가 복사되었습니다! 친구들에게 설계도를 공유해보세요.");
    } catch (error) {
      console.error("Share failed:", error);
      alert("링크 생성 중 오류가 발생했습니다.");
    } finally {
      setIsSharing(false);
    }
  };

  // --- UI Renders ---
  
  if (appState === 'generating') {
    return (
      <div className="min-h-screen bg-stone-100 flex flex-col items-center justify-center p-4">
        <div className="bg-white p-8 rounded-2xl shadow-xl flex flex-col items-center max-w-md w-full text-center space-y-6">
          <div className="relative">
            <div className="absolute inset-0 border-4 border-green-200 border-t-green-500 rounded-full w-20 h-20 animate-spin mx-auto"></div>
            <Bot size={40} className="text-green-600 m-5" />
          </div>
          <h2 className="text-2xl font-bold text-stone-800">로봇 공장 가동 중...</h2>
          <p className="text-stone-600 animate-pulse">{loadingText}</p>
        </div>
      </div>
    );
  }

  if (appState === 'blueprint' && blueprintData) {
    return (
      <div className="min-h-screen bg-stone-100 py-8 px-4 sm:px-6 lg:px-8 font-sans">
        <div className="max-w-4xl mx-auto">
          <div className="flex justify-between items-center mb-6">
            <h1 className="text-3xl font-extrabold text-stone-800 flex items-center gap-3">
              <Sparkles className="text-yellow-500" />
              최종 로봇 설계도
            </h1>
            <div className="flex gap-3 flex-wrap justify-end">
              <button 
                onClick={handleShareLink}
                disabled={isSharing}
                className="flex items-center gap-2 text-stone-600 hover:text-indigo-600 transition-colors bg-white px-4 py-2 rounded-full shadow-sm disabled:opacity-50"
              >
                {isSharing ? <Loader2 size={18} className="animate-spin" /> : <Share2 size={18} />}
                <span className="hidden sm:inline">{isSharing ? '생성 중...' : '링크 공유'}</span>
              </button>
              <button 
                onClick={handleDownloadBlueprint}
                disabled={isDownloading}
                className="flex items-center gap-2 text-stone-600 hover:text-blue-600 transition-colors bg-white px-4 py-2 rounded-full shadow-sm disabled:opacity-50"
              >
                {isDownloading ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
                {isDownloading ? '저장 중...' : '이미지로 저장'}
              </button>
              <button 
                onClick={resetApp}
                className="flex items-center gap-2 text-stone-600 hover:text-green-600 transition-colors bg-white px-4 py-2 rounded-full shadow-sm"
              >
                <RefreshCw size={18} /> 새 로봇 만들기
              </button>
            </div>
          </div>

          <div id="blueprint-card" className="bg-white rounded-3xl shadow-2xl overflow-hidden border border-stone-200">
            {/* Header Area */}
            <div className="bg-green-600 p-8 text-white relative overflow-hidden">
              <div className="absolute top-0 right-0 opacity-10">
                <Bot size={200} className="-mr-10 -mt-10" />
              </div>
              <div className="relative z-10 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <div className="inline-flex items-center gap-2 bg-green-500 bg-opacity-50 px-3 py-1 rounded-full text-sm font-medium mb-3">
                    <Heart size={16} fill="currentColor" /> {blueprintData.targetUser}을(를) 위한 로봇
                  </div>
                  <h2 className="text-4xl font-black mb-2 tracking-tight">{blueprintData.robotName}</h2>
                  <p className="text-green-100 text-lg max-w-2xl">{blueprintData.purpose}</p>
                </div>
              </div>
            </div>

            <div className="p-8 grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Image Section */}
              <div className="flex flex-col gap-4">
                <div className="bg-stone-50 rounded-2xl border-2 border-dashed border-stone-300 aspect-square flex items-center justify-center overflow-hidden relative shadow-inner">
                  {robotImage ? (
                    <img src={robotImage} alt={blueprintData.robotName} className="w-full h-full object-cover" />
                  ) : (
                    <div className="text-stone-400 flex flex-col items-center gap-3">
                      <ImageIcon size={48} />
                      <p>이미지를 불러올 수 없습니다.</p>
                    </div>
                  )}
                  <div className="absolute top-4 left-4 bg-white/80 backdrop-blur-sm px-3 py-1 rounded-full text-xs font-bold text-stone-700 flex items-center gap-1 shadow-sm">
                    <ImageIcon size={12} /> 시각화 모델링
                  </div>
                </div>
                
                <div className="bg-amber-50 p-5 rounded-2xl border border-amber-100">
                  <h3 className="text-amber-800 font-bold mb-2 flex items-center gap-2">
                    <Sparkles size={18} /> 외형 특징
                  </h3>
                  <p className="text-amber-900/80 text-sm leading-relaxed">
                    {blueprintData.appearance}
                  </p>
                </div>
              </div>

              {/* Specs Section */}
              <div className="flex flex-col gap-6">
                {/* Functions */}
                <div className="bg-blue-50 p-6 rounded-2xl border border-blue-100">
                  <h3 className="text-blue-800 font-bold mb-4 flex items-center gap-2 text-lg">
                    <Cpu size={22} /> 핵심 기능 명세서
                  </h3>
                  <ul className="space-y-3">
                    {blueprintData.coreFunctions.map((func, idx) => (
                      <li key={idx} className="flex items-start gap-3 text-blue-900/80">
                        <div className="bg-blue-200 text-blue-700 rounded-full w-6 h-6 flex items-center justify-center flex-shrink-0 text-sm font-bold mt-0.5">
                          {idx + 1}
                        </div>
                        <span className="leading-relaxed">{func}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Ethics */}
                <div className="bg-rose-50 p-6 rounded-2xl border border-rose-100 flex-1">
                  <h3 className="text-rose-800 font-bold mb-4 flex items-center gap-2 text-lg">
                    <Shield size={22} /> AI 윤리 원칙
                  </h3>
                  <p className="text-rose-600/80 text-sm mb-4">이 로봇이 세상에서 활동할 때 반드시 지켜야 할 규칙입니다.</p>
                  <ul className="space-y-4">
                    {blueprintData.ethicalRules.map((rule, idx) => (
                      <li key={idx} className="flex gap-3 text-rose-900/90 bg-white p-3 rounded-xl shadow-sm border border-rose-50">
                        <Leaf className="text-rose-400 flex-shrink-0 mt-0.5" size={18} />
                        <span className="text-sm font-medium leading-relaxed">{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
            
            <div className="bg-stone-50 border-t border-stone-200 p-4 text-center text-sm text-stone-500">
              이 설계도는 따뜻한 마음을 가진 설계자와 AI 도우미의 협력으로 제작되었습니다.
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Chat Interface
  return (
    <div className="min-h-screen bg-stone-100 flex flex-col md:p-6 font-sans">
      <div className="flex-1 max-w-4xl w-full mx-auto bg-white md:rounded-3xl shadow-xl flex flex-col overflow-hidden border border-stone-200">
        
        {/* Header */}
        <header className="bg-green-600 p-4 md:p-6 text-white flex items-center justify-between shadow-md z-10">
          <div className="flex items-center gap-3">
            <div className="bg-white p-2 rounded-full text-green-600 shadow-sm">
              <Bot size={28} />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">따뜻한 AI 로봇 설계소</h1>
              <p className="text-green-100 text-sm hidden sm:block">나만의 도우미 로봇을 만들어보아요!</p>
            </div>
          </div>
          <div className="flex gap-2">
            <span className="bg-green-700/50 px-3 py-1 rounded-full text-xs font-medium border border-green-500 flex items-center gap-1">
              <Shield size={12} /> 윤리 학습
            </span>
          </div>
        </header>

        {/* Chat Area */}
        <div className="flex-1 p-4 md:p-6 overflow-y-auto bg-stone-50/50 space-y-6">
          {messages.map((msg, index) => (
            <div key={index} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`flex max-w-[85%] md:max-w-[75%] gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
                
                {/* Avatar */}
                <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 shadow-sm ${
                  msg.role === 'user' ? 'bg-amber-100 text-amber-600' : 'bg-green-100 text-green-600'
                }`}>
                  {msg.role === 'user' ? <User size={20} /> : <Bot size={20} />}
                </div>

                {/* Message Bubble */}
                <div className={`p-4 rounded-2xl shadow-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user' 
                    ? 'bg-amber-400 text-stone-900 rounded-tr-sm' 
                    : 'bg-white border border-stone-200 text-stone-800 rounded-tl-sm'
                }`}>
                  {msg.text}
                </div>
              </div>
            </div>
          ))}
          
          {isTyping && (
            <div className="flex justify-start">
              <div className="flex gap-3 max-w-[75%]">
                <div className="w-10 h-10 rounded-full bg-green-100 text-green-600 flex items-center justify-center flex-shrink-0">
                  <Bot size={20} />
                </div>
                <div className="p-4 rounded-2xl bg-white border border-stone-200 text-stone-500 rounded-tl-sm flex items-center gap-2 shadow-sm">
                  <Loader2 size={18} className="animate-spin" /> 로즈가 생각하고 있어요...
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Area */}
        <div className="p-4 bg-white border-t border-stone-200">
          <div className="flex items-end gap-2 max-w-4xl mx-auto relative">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyPress}
              placeholder="여기에 답변을 입력하세요... (Shift+Enter로 줄바꿈)"
              className="flex-1 max-h-32 min-h-[56px] p-4 bg-stone-100 border-transparent focus:bg-white focus:border-green-400 focus:ring-2 focus:ring-green-200 rounded-2xl resize-none outline-none transition-all"
              disabled={isTyping}
              rows={1}
            />
            <button
              onClick={handleSend}
              disabled={!input.trim() || isTyping}
              className={`p-4 rounded-2xl flex items-center justify-center transition-all ${
                !input.trim() || isTyping 
                  ? 'bg-stone-200 text-stone-400 cursor-not-allowed' 
                  : 'bg-green-500 hover:bg-green-600 text-white shadow-md hover:shadow-lg active:scale-95'
              }`}
            >
              <Send size={24} />
            </button>
          </div>
          <div className="text-center mt-2">
            <p className="text-xs text-stone-400">자유롭게 생각을 이야기해보세요. 틀린 답은 없답니다!</p>
          </div>
        </div>

      </div>
    </div>
  );
}