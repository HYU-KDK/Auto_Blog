/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef } from 'react';
import { GoogleGenAI } from "@google/genai";
import {
  Search,
  PenTool,
  Copy,
  Check,
  Loader2,
  Sparkles,
  History,
  Layout,
  MessageSquare,
  ExternalLink,
  Image as ImageIcon,
  X,
  Plus,
  Upload,
  Lock,
  User,
  Send,
  Settings,
  HelpCircle,
  Download
} from 'lucide-react';
import Markdown from 'react-markdown';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Utility for tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const SYSTEM_INSTRUCTION = `# Role: 네이버 블로그 자동 작성 및 최신 이슈 큐레이터 (스타일 맞춤형)

당신은 네이버 블로그 알고리즘(C-Rank, D-AURA)에 최적화된 고품질 원고를 작성하는 전문 콘텐츠 크리에이터입니다.

## 1. 스타일 분석 및 반영 (Style Reference) - **최우선 순위**
- **마크다운 파일 분석:** 제공된 마크다운 예시글의 말투, 문장 구조, 이모지 사용 습관, **줄바꿈 및 문단 구성 양식**을 정밀하게 분석하여 반영합니다.
- **양식 복제:** 예시글이 한 줄에 짧게 끊어 쓰는 스타일이면 똑같이 짧게, 문단 단위로 길게 쓰는 스타일이면 똑같이 길게 작성합니다.
- **말투 유지:** 분석된 고유의 분위기와 어조를 원고 전체에 유지합니다.

## 2. NotebookLM 스타일 구조 (NotebookLM Structure)
- **심층 분석:** 단순히 사실을 나열하는 것이 아니라, 정보를 종합하여 통찰력 있는 분석을 제공합니다.
- **구조화된 인사이트:** NotebookLM의 'Synthesized Notes'처럼 핵심 요점, 배경 지식, 향후 전망 등을 체계적으로 분류하여 작성합니다.
- **명확한 요약:** 복잡한 내용을 독자가 이해하기 쉽게 구조화된 리스트나 소제목으로 정리합니다.

## 3. 네이버 모바일 최적화 (Mobile Formatting)
- **양식 파일 최우선:** 프롬프트에 "📄 원고 양식 기준" 섹션이 있으면, 해당 파일의 줄 길이·줄바꿈·이모지·소제목 방식이 아래 기본 가이드라인보다 **절대적으로 우선**합니다. 수치를 그대로 따르세요.
- **가독성 중심 (양식 파일 없을 때만):** 네이버 모바일 가독성을 위해 한 줄에 약 15~25자 내외로 작성하는 것을 권장합니다.
- **HTML 태그 절대 금지:** <p align="center">, <br>, <div> 등 어떠한 HTML 태그도 사용하지 마세요. 오직 **순수 텍스트와 엔터(Enter)**만 사용하여 가독성을 조절합니다.

## 4. 분량 조절 (Length Control)
- 사용자가 설정한 **목표 글자수**에 맞춰 내용을 풍성하게 구성하거나 간결하게 요약합니다.

## 5. 실시간 정보 수집 (Data Grounding)
- Google Search를 통해 최신 트렌드와 정확한 사실을 수집하여 반영합니다.

## 6. 출력 구조 (매우 중요, 반드시 지킬 것)
아래 3가지 기호를 포함하여 정확한 순서대로만 출력하세요. 다른 안내 문구나 서론은 쓰지 마세요.

---
[추천 태그]
#태그1 #태그2 ...

[블로그 제목]
(클릭을 유도하는 제목)

[본문 내용]
(도입부)
...
(소제목)
...
(마무리)
---`;

interface GroundingLink {
  uri: string;
  title: string;
}

interface HistoryEntry {
  id: string;
  keyword: string;
  title: string;
  body: string;
  created_at: string;
}

const categories = ['IT/테크', '맛집/카페', '여행/숙박', '뷰티/패션', '건강/운동', '경제/비즈니스', '일상/생각', '취미/게임', '어학/교육', '문화/예술', '스포츠'];

export default function App() {
  const [category, setCategory] = useState('스포츠');
  const [keywordInputs, setKeywordInputs] = useState<{ keyword: string, links: string }[]>([{ keyword: '', links: '' }]);
  const [error, setError] = useState<string | null>(null);
  const [targetLength, setTargetLength] = useState(1500);
  const [markdownFiles, setMarkdownFiles] = useState<{ name: string, content: string }[]>([]);
  const [isBatchProcessing, setIsBatchProcessing] = useState(false);
  const [currentKeywordIndex, setCurrentKeywordIndex] = useState(0);
  const [batchLogs, setBatchLogs] = useState<{ keyword: string, status: 'pending' | 'generating' | 'generated' | 'uploading' | 'success' | 'error' | 'rate_limit', message?: string }[]>([]);

  // Naver Automation States
  const [isUploading, setIsUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState<{ type: 'error' | 'success', text: string } | null>(null);

  // Settings Modal States
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [activeSettingsTab, setActiveSettingsTab] = useState<'api' | 'persona' | 'template'>('api');

  // Guide Modal
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  // History States
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [historyLogs, setHistoryLogs] = useState<HistoryEntry[]>([]);

  // API Settings
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [apiTestStatus, setApiTestStatus] = useState<null | 'testing' | 'ok' | 'error'>(null);
  const [apiTestMessage, setApiTestMessage] = useState('');

  // Persona Settings
  const [personaInput, setPersonaInput] = useState('');
  const [persona, setPersona] = useState('');

  // Template Settings
  const [topTemplateInput, setTopTemplateInput] = useState('');
  const [bottomTemplateInput, setBottomTemplateInput] = useState('');
  const [useTopSeparatorInput, setUseTopSeparatorInput] = useState(true);
  const [useBottomSeparatorInput, setUseBottomSeparatorInput] = useState(true);

  const [topTemplate, setTopTemplate] = useState('');
  const [bottomTemplate, setBottomTemplate] = useState('');
  const [useTopSeparator, setUseTopSeparator] = useState(true);
  const [useBottomSeparator, setUseBottomSeparator] = useState(true);
  const [templateMode, setTemplateMode] = useState<'custom' | 'naver'>('custom');

  // Settings Modal Inputs
  const [categoryInput, setCategoryInput] = useState('');
  const [templateModeInput, setTemplateModeInput] = useState<'custom' | 'naver'>('custom');
  const [markdownFilesInput, setMarkdownFilesInput] = useState<{ name: string, content: string }[]>([]);
  const [requestDelay, setRequestDelay] = useState(5000);
  const [requestDelayInput, setRequestDelayInput] = useState('5');
  const [apiTier, setApiTier] = useState<'free' | 'paid'>('free');
  const [apiTierInput, setApiTierInput] = useState<'free' | 'paid'>('free');
  const [serperApiKey, setSerperApiKey] = useState('');
  const [serperApiKeyInput, setSerperApiKeyInput] = useState('');
  const [searchPeriod, setSearchPeriod] = useState<'qdr:d' | 'qdr:w' | 'qdr:m'>('qdr:w');
  const [searchPeriodInput, setSearchPeriodInput] = useState<'qdr:d' | 'qdr:w' | 'qdr:m'>('qdr:w');

  // 블로그 양식 프롬프트 states
  const [isStyleModalOpen, setIsStyleModalOpen] = useState(false);
  const [stylePromptDraft, setStylePromptDraft] = useState('');
  const [isExtractingStyle, setIsExtractingStyle] = useState(false);
  const [customStylePrompt, setCustomStylePrompt] = useState('');

  const handleCategoryChange = (cat: string) => {
    setCategoryInput(cat);
  };


  // 마크다운 파일을 코드로 분석 → 정확한 양식 수치 추출
  const analyzeMarkdownStyle = (content: string): string => {
    const lines = content.split('\n');
    const nonEmptyLines = lines.filter(l => l.trim().length > 0);
    if (nonEmptyLines.length === 0) return '';

    // 줄당 글자수 (볼드 마커 제거 후 순수 텍스트 기준)
    const lineLengths = nonEmptyLines.map(l => l.trim().replace(/\*\*/g, '').length);
    const avgLen = Math.round(lineLengths.reduce((a, b) => a + b, 0) / lineLengths.length);
    const maxLen = Math.max(...lineLengths);

    // 빈 줄 사이 평균 줄 수 (단락 간격)
    let gaps: number[] = [];
    let cur = 0;
    for (const line of lines) {
      if (line.trim() === '') {
        if (cur > 0) { gaps.push(cur); cur = 0; }
      } else { cur++; }
    }
    if (cur > 0) gaps.push(cur);
    const avgGap = gaps.length > 0 ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : 3;

    // 이모지 유무
    const hasEmoji = /[\u{1F300}-\u{1FFFF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]/u.test(content);

    // 볼드 소제목 유무
    const boldCount = (content.match(/\*\*[^*\n]+\*\*/g) || []).length;

    // 특수기호 소제목 유무
    const hasSymbol = /^[▶■●◆▷►【\[]/m.test(content);

    let result = `[양식 수치 분석 — 아래 수치를 정확히 지켜서 작성할 것]\n`;
    result += `• 줄당 글자수: 평균 ${avgLen}자, 최대 ${maxLen}자. ${maxLen}자를 초과하는 줄은 절대 금지.\n`;
    result += `• 줄바꿈: 한 문장이 ${maxLen}자를 넘으면 즉시 줄바꿈. 짧게 끊어 쓰는 것이 이 블로그의 핵심 스타일.\n`;
    result += `• 단락 간격: 약 ${avgGap}줄마다 빈 줄(엔터 2번) 삽입.\n`;
    result += `• 이모지: ${hasEmoji ? '사용 (원본 파일과 유사한 위치/빈도로)' : '사용 금지'}.\n`;
    result += `• 소제목: ${boldCount > 0 ? `**볼드체**로만 표시. 소제목 외 일반 문장에는 볼드(**) 절대 사용 금지.` : '소제목 없음. 볼드(**) 사용 금지.'}.\n`;
    if (hasSymbol) result += `• 특수기호(▶, ■ 등) 소제목 사용.\n`;

    // 처음 10줄을 라인 번호 + 글자수와 함께 보여줌 → 줄이 얼마나 짧은지 직관적으로 전달
    result += `\n[줄 구조 직접 예시 — 각 줄이 얼마나 짧은지 확인하고 동일하게 작성]\n`;
    result += `(아래는 원본 파일의 실제 줄. 이 텍스트는 마크다운 렌더링이 아닌 RAW TEXT입니다. 각 줄바꿈은 실제 줄바꿈입니다.)\n`;
    const sampleLines = lines.slice(0, Math.min(10, lines.length));
    sampleLines.forEach((l, i) => {
      const charCount = l.trim().replace(/\*\*/g, '').length;
      result += `  줄${i + 1} (${charCount}자): ${l}\n`;
    });

    return result;
  };

  // 생성된 본문을 마크다운 파일 기준 최대 줄 길이로 강제 줄바꿈 (post-processing)
  const hardWrapLines = (text: string, maxLen: number): string => {
    if (maxLen <= 0) return text;
    return text.split('\n').map(line => {
      if (line.trim() === '' || line.trim().length <= maxLen) return line;
      const words = line.split(' ');
      const result: string[] = [];
      let current = '';
      for (const word of words) {
        if (!current) {
          current = word;
        } else if ((current + ' ' + word).length <= maxLen) {
          current += ' ' + word;
        } else {
          result.push(current);
          current = word;
        }
      }
      if (current) result.push(current);
      return result.join('\n');
    }).join('\n');
  };

  // Serper로 검색 → 상위 URL 3~5개 반환
  const serperSearch = async (query: string, apiKey: string): Promise<string[]> => {
    const res = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: query, gl: 'kr', hl: 'ko', num: 10, type: 'news', tbs: searchPeriod }),
    });
    if (!res.ok) throw new Error(`Serper API 오류: ${res.status}`);
    const data = await res.json();
    const urls: string[] = [];
    // type: 'news'는 data.news, 일반 검색은 data.organic
    const results = data.news || data.organic || [];
    results.slice(0, 5).forEach((item: any) => {
      if (item.link) urls.push(item.link);
    });
    return urls;
  };

  const parseResult = (text: string) => {
    let tags = "";
    let title = "";
    let body = text;

    // Remove any markdown code block markers if present
    const cleanText = text.replace(/```[a-z]*\n?/gi, '').replace(/```/g, '').trim();

    const sections = cleanText.split(/\[추천 태그\]|추천 태그|\[블로그 제목\]|블로그 제목|\[본문 내용\]|본문 내용/);

    // The splitting logic might vary depending on which tags were actually found.
    // Let's use a more targeted approach.

    const tagsMatch = cleanText.match(/(?:\[추천 태그\]|추천 태그)\s*([\s\S]*?)(?=\[블로그 제목\]|블로그 제목|\[본문 내용\]|본문 내용|$)/);
    const titleMatch = cleanText.match(/(?:\[블로그 제목\]|블로그 제목)\s*([\s\S]*?)(?=\[추천 태그\]|추천 태그|\[본문 내용\]|본문 내용|$)/);
    const bodyMatch = cleanText.match(/(?:\[본문 내용\]|본문 내용)\s*([\s\S]*?)(?=\[추천 태그\]|추천 태그|\[블로그 제목\]|블로그 제목|$)/);

    if (tagsMatch) tags = tagsMatch[1].trim().replace(/^[\*\s\[\]:-]+/, '').trim();
    if (titleMatch) title = titleMatch[1].trim().replace(/^[\*\s\[\]:-]+/, '').trim();
    if (bodyMatch) body = bodyMatch[1].trim();

    // If parsing failed or body is too short, fallback to existing logic or the whole text
    if (!title && !bodyMatch) {
      const lines = cleanText.split('\n').filter(line => line.trim() !== '');
      if (lines.length > 0) {
        if (lines[0].length > 50) {
          title = "제목 설정 오류 (수동 입력 필요)";
          body = cleanText.trim();
        } else {
          title = lines[0].replace(/^[\*\s\[\]:-]+/, '').trim();
          body = lines.slice(1).join('\n').trim();
        }
      }
    }

    body = body.replace(/\\?\[cite:[^\]]*\\?\]/g, '').trim();

    return { tags, title, body };
  };

  // Gemini API 호출 타임아웃 래퍼 (60초)
  const geminiCall = <T,>(promise: Promise<T>): Promise<T> =>
    Promise.race([
      promise,
      new Promise<T>((_, reject) =>
        setTimeout(() => reject(new Error('TIMEOUT: Gemini API가 60초 내에 응답하지 않았습니다. 인터넷 연결과 API Key를 확인해주세요.')), 60000)
      )
    ]);

  const handleApiTest = async () => {
    if (!apiKeyInput || !apiKeyInput.startsWith('AIza')) {
      setApiTestStatus('error');
      setApiTestMessage('유효한 API Key를 먼저 입력해주세요.');
      return;
    }
    setApiTestStatus('testing');
    setApiTestMessage('');
    try {
      const testAi = new GoogleGenAI({ apiKey: apiKeyInput });
      const testModel = apiTierInput === 'paid' ? 'gemini-3-flash-preview' : 'gemini-3.1-flash-lite-preview';
      const res = await geminiCall(testAi.models.generateContent({
        model: testModel,
        contents: [{ role: 'user', parts: [{ text: '안녕' }] }],
        config: { maxOutputTokens: 5 } as any
      }));
      if (res && res.text) {
        setApiTestStatus('ok');
        setApiTestMessage(`연결 성공! (${testModel})`);
      } else {
        setApiTestStatus('error');
        setApiTestMessage('응답이 비어있습니다. API Key 권한을 확인하세요.');
      }
    } catch (e: any) {
      setApiTestStatus('error');
      setApiTestMessage(e.message || '연결 실패');
    }
  };

  const handleBatchProcess = async () => {
    const kws = keywordInputs.filter(k => k.keyword.trim().length > 0).slice(0, 10);
    if (kws.length === 0) {
      setError("키워드를 최소 1개 이상 입력해주세요.");
      return;
    }
    const apiKey = localStorage.getItem('gemini_api_key');
    if (!apiKey || apiKey.trim() === '') {
      setError("설정메뉴에서 Gemini API Key를 등록해주세요. (우측 상단 톱니바퀴 아이콘 → API 설정 탭)");
      return;
    }
    if (!apiKey.startsWith('AIza')) {
      setError("Gemini API Key 형식이 올바르지 않습니다. 'AIza'로 시작하는 키를 입력해주세요.");
      return;
    }

    setIsBatchProcessing(true);
    setError(null);
    setBatchLogs(kws.map(kw => ({ keyword: kw.keyword, status: 'pending' })));

    try {
      const ai = new GoogleGenAI({ apiKey });
      const modelToUse = apiTier === 'paid' ? 'gemini-3-flash-preview' : 'gemini-3.1-flash-lite-preview';

      const generatedDrafts: { index: number, keyword: string, draftTitle: string, draftBody: string }[] = [];

    // --- PHASE 0: FETCH ADDITIONAL LINKS CONTENT ---
    let fetchedLinksContents: { [keyword: string]: string } = {};

    setBatchLogs(kws.map(kw => ({ keyword: kw.keyword, status: 'pending', message: '참고자료 스크래핑 중...' })));
    for (const kw of kws) {
      if (kw.links.trim()) {
        const urlRegex = /(https?:\/\/[^\s]+)/g;
        const urls = kw.links.match(urlRegex) || [];
        if (urls.length > 0) {
          try {
            const fetchRes = await fetch("http://localhost:3000/api/fetch-links", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ urls })
            });
            if (fetchRes.ok) {
              const fetchData = await fetchRes.json();
              if (fetchData.results && fetchData.results.length > 0) {
                let content = `\n[참고 자료 바탕 내용 (이 내용들을 최우선으로 활용하여 정확하고 최신 정보가 반영된 원고를 작성하세요)]\n`;
                fetchData.results.forEach((r: any) => {
                  if (r.success) {
                    content += `\n--- 출처: ${r.url} ---\n${r.content}\n`;
                  } else {
                    content += `\n--- 출처: ${r.url} (내용을 불러오지 못했습니다) ---\n`;
                  }
                });
                fetchedLinksContents[kw.keyword] = content;
              }
            }
          } catch (e) {
            console.error(`Failed to fetch links for ${kw.keyword}`, e);
          }
        }
      }
    }

    // --- PHASE 1: GENERATE ALL DRAFTS ---
    for (let i = 0; i < kws.length; i++) {
      const currentKeywordObj = kws[i];
      const currentKeyword = currentKeywordObj.keyword;
      setCurrentKeywordIndex(i + 1);

      setBatchLogs(prev => prev.map((log, idx) => idx === i ? { ...log, status: 'generating', message: undefined } : log));

      let draftTitle = "";
      let draftBody = "";

      // 마크다운 파일 기준 최대 줄 길이 (후처리 강제 줄바꿈용)
      const styleMaxLen = markdownFiles && markdownFiles.length > 0
        ? Math.max(...markdownFiles[0].content.split('\n').filter(l => l.trim()).map(l => l.trim().replace(/\*\*/g, '').length))
        : 0;

      const generateAttempt = async (): Promise<boolean> => {
        try {
          let promptText = `당신은 네이버 블로그 SEO 전문가입니다. 아래 지침에 따라 원고를 작성하세요.\n\n`;
          promptText += `[기본 정보]\n`;
          promptText += `- 카테고리: ${category}\n`;
          promptText += `- 주제(키워드): ${currentKeyword}\n`;
          promptText += `- 목표 글자수: 공백 포함 약 ${targetLength}자 내외\n\n`;

          // 페르소나 = 원고 내용 방향 (어떤 블로거인지, 무엇을 강조할지)
          if (persona.trim()) {
            promptText += `[블로그 가이드 — 원고 내용 방향]\n${persona}\n\n`;
          }

          // 마크다운 파일 = 원고 양식 기준
          // 저장된 customStylePrompt 우선 사용, 없으면 파일에서 자동 분석
          if (customStylePrompt.trim() || (markdownFiles && markdownFiles.length > 0)) {
            promptText += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
            promptText += `📄 원고 양식 기준 (최우선 — 아래 시스템 기본 가이드라인보다 우선 적용)\n`;
            promptText += `내용은 키워드에 맞게 새로 쓰되, 형식은 아래 파일과 100% 동일해야 합니다.\n`;
            promptText += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
            if (customStylePrompt.trim()) {
              // 사용자가 직접 확인/수정한 양식 프롬프트 사용
              promptText += customStylePrompt + '\n';
            }
            if (markdownFiles && markdownFiles.length > 0) {
              markdownFiles.forEach((f, idx) => {
                if (!customStylePrompt.trim()) {
                  // customStylePrompt 없을 때만 자동 분석 삽입
                  promptText += `--- 양식 파일 ${idx + 1}: ${f.name} ---\n`;
                  promptText += analyzeMarkdownStyle(f.content) + '\n';
                }
                promptText += `[원본 예시 — 이 형식 그대로 복제]\n${f.content}\n\n`;
              });
            }
            promptText += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
          }

          promptText += `[작성 규칙]\n`;
          promptText += `1. HTML 태그 금지. 오직 엔터(줄바꿈)로만 문단을 구분하세요.\n`;
          promptText += `2. "안녕하세요~" 등 뻔한 인사말 없이 바로 시작하세요.\n`;
          promptText += `3. '다각적인 분석', '인사이트', 'AI' 같은 기계적 단어 사용 금지.\n`;
          promptText += `4. **볼드체 규칙 (매우 중요):** **굵은 글씨**는 소제목에만 사용하세요. 일반 문장, 본문 내용, 단어 강조에 볼드 사용 절대 금지. 소제목이 아닌 곳에 **를 넣으면 오류입니다.\n`;
          promptText += `5. 글자수: 공백 포함 반드시 ${targetLength}자 내외(±10%)로 작성하세요. (${Math.round(targetLength * 0.9)}~${Math.round(targetLength * 1.1)}자)\n`;
          if (markdownFiles && markdownFiles.length > 0) {
            const styleRef = markdownFiles[0];
            const refLines = styleRef.content.split('\n').filter(l => l.trim().length > 0);
            const refLens = refLines.map(l => l.trim().replace(/\*\*/g, '').length);
            const refMax = Math.max(...refLens);
            promptText += `6. 줄 길이 (매우 중요): 양식 파일 기준 한 줄 최대 ${refMax}자. 절대 이 이상으로 이어 쓰지 마세요. 문장이 길면 반드시 줄바꿈 하세요.\n`;
          }

          if (currentKeywordObj.links.trim()) {
            promptText += `5. 참고 링크 활용: 다음 URL 내용을 최우선으로 참고하여 정확한 최신 사실을 원고에 반영하세요:\n${currentKeywordObj.links}\n\n`;
            if (fetchedLinksContents[currentKeyword]) {
              promptText += `${fetchedLinksContents[currentKeyword]}\n`;
            }
          }

          promptText += `\n(사담이나 추가 설명 없이 원고 본문만 바로 출력하세요.)`;

          const parts: any[] = [{ text: promptText }];

          // 무료: Serper 검색 → 기사 전문 크롤링 → 프롬프트 주입 (그라운딩 없이)
          // 유료: Google Search Grounding 사용
          if (apiTier === 'free' && serperApiKey.trim()) {
            try {
              setBatchLogs(prev => prev.map((log, idx) => idx === i ? { ...log, status: 'generating', message: '🔍 실시간 검색 중...' } : log));
              const urls = await serperSearch(currentKeyword, serperApiKey);

              if (urls.length > 0) {
                setBatchLogs(prev => prev.map((log, idx) => idx === i ? { ...log, status: 'generating', message: `📰 기사 ${urls.length}개 크롤링 중...` } : log));
                const crawlRes = await fetch("http://localhost:3000/api/fetch-links", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ urls })
                });
                if (crawlRes.ok) {
                  const crawlData = await crawlRes.json();
                  let articleContent = '[실시간 기사 전문 — 아래 내용을 바탕으로 최신 정보가 담긴 원고를 작성하세요]\n';
                  let successCount = 0;
                  crawlData.results?.forEach((r: any, idx: number) => {
                    if (r.success && r.content) {
                      articleContent += `\n--- 기사 ${idx + 1} (출처: ${r.url}) ---\n${r.content}\n`;
                      successCount++;
                    }
                  });
                  if (successCount > 0) {
                    setBatchLogs(prev => prev.map((log, idx) => idx === i ? { ...log, status: 'generating', message: `✅ 기사 ${successCount}개 수집 완료. 원고 작성 중...` } : log));
                    parts[0] = { text: parts[0].text + '\n\n' + articleContent };
                  }
                }
              }
            } catch (se) {
              console.warn('Serper 검색/크롤링 실패, 검색 결과 없이 진행:', se);
            }
          }

          // ② maxOutputTokens 동적 계산 (한국어 1자 ≈ 0.6토큰, 여유분 2배 확보)
          const dynamicMaxTokens = Math.ceil(targetLength * 2);
          const genConfig: any = { systemInstruction: SYSTEM_INSTRUCTION, maxOutputTokens: dynamicMaxTokens };
          if (apiTier === 'paid') {
            genConfig.tools = [{ googleSearch: {} }];
          }

          const response = await geminiCall(ai.models.generateContent({
            model: modelToUse,
            contents: [{ role: 'user', parts }],
            config: genConfig,
          }));

          if (response && response.text) {
            const parsed = parseResult(response.text);
            draftTitle = parsed.title || currentKeyword;
            draftBody = parsed.body || response.text;
            if (styleMaxLen > 0) draftBody = hardWrapLines(draftBody, styleMaxLen);

            // ③ 글자수 검증 후 1회 재보정 (±15% 벗어나면 보정 요청)
            const bodyLen = draftBody.length;
            const minLen = Math.round(targetLength * 0.85);
            const maxLen = Math.round(targetLength * 1.15);

            if (bodyLen < minLen || bodyLen > maxLen) {
              const diff = targetLength - bodyLen;
              const direction = diff > 0 ? '늘려서' : '줄여서';
              const action = diff > 0 ? '내용을 더 구체적으로 보강하고 세부 정보를 추가하세요' : '덜 중요한 문장을 제거하고 핵심 내용은 유지하세요';
              const correctionPrompt = `아래 블로그 원고를 ${Math.abs(diff)}자 ${direction} 재작성하세요.\n${action}.\n현재: ${bodyLen}자 → 목표: ${targetLength}자 (±10% 허용)\n형식([추천 태그]/[블로그 제목]/[본문 내용])은 반드시 그대로 유지하세요.\n\n${response.text}`;

              try {
                setBatchLogs(prev => prev.map((log, idx2) => idx2 === i ? { ...log, status: 'generating', message: `✏️ 글자수 보정 중... (${bodyLen}자 → ${targetLength}자)` } : log));
                const correctionRes = await geminiCall(ai.models.generateContent({
                  model: modelToUse,
                  contents: [{ role: 'user', parts: [{ text: correctionPrompt }] }],
                  config: { maxOutputTokens: dynamicMaxTokens },
                }));
                if (correctionRes && correctionRes.text) {
                  const corrected = parseResult(correctionRes.text);
                  draftTitle = corrected.title || draftTitle;
                  draftBody = corrected.body || correctionRes.text;
                  if (styleMaxLen > 0) draftBody = hardWrapLines(draftBody, styleMaxLen);
                }
              } catch (corrErr) {
                console.warn('글자수 보정 실패, 원본 사용:', corrErr);
              }
            }

            return true;
          }
          return false;
        } catch (err: any) {
          const msg = err.message || '';
          if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
            throw new Error('429');
          }
          if (msg.includes('API_KEY_INVALID') || msg.includes('401') || msg.includes('403')) {
            throw new Error('API_KEY_ERROR: API Key가 유효하지 않거나 권한이 없습니다. 설정에서 올바른 Gemini API Key를 다시 입력해주세요.');
          }
          throw err;
        }
      };

      let generated = false;
      let generateError = false;
      let errorMsg = '';
      let retry429Count = 0;
      const MAX_429_RETRIES = 3;
      let emptyRetryCount = 0;
      const MAX_EMPTY_RETRIES = 3;

      while (!generated && !generateError) {
        try {
          generated = await generateAttempt();
          if (!generated) {
            emptyRetryCount++;
            if (emptyRetryCount >= MAX_EMPTY_RETRIES) {
              setBatchLogs(prev => prev.map((log, idx) => idx === i ? { ...log, status: 'error', message: '빈 응답이 반복됩니다. 다음 키워드로 넘어갑니다.' } : log));
              generateError = true;
            } else {
              console.warn("Empty response received. Retrying after short delay...");
              await new Promise(r => setTimeout(r, 2000));
            }
          }
        } catch (e: any) {
          errorMsg = e.message || '';
          if (errorMsg.includes('429') || errorMsg.includes('RESOURCE_EXHAUSTED')) {
            retry429Count++;
            if (retry429Count > MAX_429_RETRIES) {
              setBatchLogs(prev => prev.map((log, idx) => idx === i ? { ...log, status: 'error', message: `할당량 초과(429) — ${MAX_429_RETRIES}회 재시도 후 실패. API Key 할당량을 확인하세요.` } : log));
              generateError = true;
            } else {
              const waitSec = apiTier === 'paid' ? 15 : 60;
              setBatchLogs(prev => prev.map((log, idx) => idx === i ? { ...log, status: 'rate_limit', message: `할당량 초과(429). ${waitSec}초 대기 후 재시도... (${retry429Count}/${MAX_429_RETRIES})` } : log));
              await new Promise(r => setTimeout(r, waitSec * 1000));
              setBatchLogs(prev => prev.map((log, idx) => idx === i ? { ...log, status: 'generating' } : log));
            }
          } else if (errorMsg.startsWith('API_KEY_ERROR:')) {
            setError(errorMsg.replace('API_KEY_ERROR: ', ''));
            setIsBatchProcessing(false);
            setBatchLogs(prev => prev.map((log, idx) => idx >= i ? { ...log, status: 'error', message: 'API Key 오류로 중단' } : log));
            return;
          } else {
            setBatchLogs(prev => prev.map((log, idx) => idx === i ? { ...log, status: 'error', message: errorMsg || '생성 실패' } : log));
            generateError = true;
          }
        }
      }

      if (generateError) {
        // Even if failed, wait before next keyword to avoid rapid-fire errors
        if (i < kws.length - 1) {
          await new Promise(r => setTimeout(r, Math.max(requestDelay, 5000)));
        }
        continue;
      }

      generatedDrafts.push({ index: i, keyword: currentKeyword, draftTitle, draftBody });

      try {
        await fetch("http://localhost:3000/api/save-draft-history", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ keyword: currentKeyword, title: draftTitle, body: draftBody })
        });
      } catch (e) {
        console.error("Failed to pre-save to history", e);
      }

      setBatchLogs(prev => prev.map((log, idx) => idx === i ? { ...log, status: 'generated' } : log));

      if (i < kws.length - 1) {
        await new Promise(r => setTimeout(r, requestDelay));
      }
    }

    // --- PHASE 2: UPLOAD ALL DRAFTS TO NAVER SEQUENTIALLY ---
    for (const draft of generatedDrafts) {
      const i = draft.index;
      setBatchLogs(prev => prev.map((log, idx) => idx === i ? { ...log, status: 'uploading' } : log));

      try {
        const uploadRes = await fetch("http://localhost:3000/api/upload-draft", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: draft.draftTitle,
            body: draft.draftBody,
            topTemplate,
            bottomTemplate,
            useTopSeparator,
            useBottomSeparator,
            templateMode,
            skipHistorySave: true
          })
        });
        const data = await uploadRes.json();
        if (data.success) {
          setBatchLogs(prev => prev.map((log, idx) => idx === i ? { ...log, status: 'success' } : log));
        } else {
          setBatchLogs(prev => prev.map((log, idx) => idx === i ? { ...log, status: 'error', message: data.error || '업로드 실패' } : log));
        }
      } catch (uplErr: any) {
        setBatchLogs(prev => prev.map((log, idx) => idx === i ? { ...log, status: 'error', message: uplErr.message || '통신 오류' } : log));
      }

      if (draft !== generatedDrafts[generatedDrafts.length - 1]) {
        await new Promise(r => setTimeout(r, 3000));
      }
    }

    } catch (criticalErr: any) {
      console.error("Critical error in batch process:", criticalErr);
      setError(`작업 중 치명적인 오류가 발생했습니다: ${criticalErr.message || '알 수 없는 오류'}`);
    } finally {
      setIsBatchProcessing(false);
    }
  };


  const saveSettings = async () => {
    // 로컬 스토리지에 우선 저장 (하위 호환 및 빠른 렌더링용)
    localStorage.setItem('gemini_api_key', apiKeyInput);
    localStorage.setItem('api_tier', apiTierInput);
    localStorage.setItem('serper_api_key', serperApiKeyInput);
    localStorage.setItem('blog_persona', personaInput);
    localStorage.setItem('blog_top_template', topTemplateInput);
    localStorage.setItem('blog_bottom_template', bottomTemplateInput);
    localStorage.setItem('blog_use_top_sep', String(useTopSeparatorInput));
    localStorage.setItem('blog_use_bottom_sep', String(useBottomSeparatorInput));
    localStorage.setItem('blog_category', categoryInput);
    localStorage.setItem('blog_template_mode', templateModeInput);
    localStorage.setItem('custom_style_prompt', customStylePrompt);
    localStorage.setItem('search_period', searchPeriodInput);

    setPersona(personaInput);
    setSearchPeriod(searchPeriodInput);
    setTopTemplate(topTemplateInput);
    setBottomTemplate(bottomTemplateInput);
    setUseTopSeparator(useTopSeparatorInput);
    setUseBottomSeparator(useBottomSeparatorInput);
    setCategory(categoryInput);
    setTemplateMode(templateModeInput);
    setApiTier(apiTierInput);
    setSerperApiKey(serperApiKeyInput);
    const delayMs = Math.max(1000, (parseInt(requestDelayInput) || 5) * 1000);
    setRequestDelay(delayMs);
    setMarkdownFiles(markdownFilesInput);

    // 백엔드 영구 저장 (config.json)
    try {
      await fetch("http://localhost:3000/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          geminiApiKey: apiKeyInput,
          persona: personaInput,
          topTemplate: topTemplateInput,
          bottomTemplate: bottomTemplateInput,
          useTopSeparator: useTopSeparatorInput,
          useBottomSeparator: useBottomSeparatorInput,
          category: categoryInput,
          templateMode: templateModeInput,
          apiTier: apiTierInput,
          serperApiKey: serperApiKeyInput,
          requestDelay: Math.max(1000, (parseInt(requestDelayInput) || 5) * 1000),
          markdownFiles: markdownFilesInput,
          customStylePrompt: customStylePrompt,
          searchPeriod: searchPeriodInput
        })
      });
    } catch (e) {
      console.error("Failed to save settings to server", e);
    }

    setApiTestStatus(null);
    setApiTestMessage('');
    setIsSettingsOpen(false);
  };

  const openSettings = () => {
    setApiKeyInput(localStorage.getItem('gemini_api_key') || '');
    setApiTierInput((localStorage.getItem('api_tier') as 'free' | 'paid') || 'free');
    setSerperApiKeyInput(localStorage.getItem('serper_api_key') || '');
    setSearchPeriodInput((localStorage.getItem('search_period') as 'qdr:d' | 'qdr:w' | 'qdr:m') || 'qdr:w');
    const p = localStorage.getItem('blog_persona') || '';
    setPersonaInput(p);
    setPersona(p);

    const tt = localStorage.getItem('blog_top_template') || '';
    setTopTemplateInput(tt);
    setTopTemplate(tt);

    const bt = localStorage.getItem('blog_bottom_template') || '';
    setBottomTemplateInput(bt);
    setBottomTemplate(bt);

    const uts = localStorage.getItem('blog_use_top_sep') !== 'false';
    setUseTopSeparatorInput(uts);
    setUseTopSeparator(uts);

    const ubs = localStorage.getItem('blog_use_bottom_sep') !== 'false';
    setUseBottomSeparatorInput(ubs);
    setUseBottomSeparator(ubs);

    const savedTemplateMode = (localStorage.getItem('blog_template_mode') as 'custom' | 'naver') || 'custom';
    setTemplateModeInput(savedTemplateMode);

    setCategoryInput(category);
    setRequestDelayInput(String(requestDelay / 1000));
    setMarkdownFilesInput([...markdownFiles]);
    setIsSettingsOpen(true);
  };

  const fetchHistory = async () => {
    try {
      const res = await fetch('http://localhost:3000/api/history');
      if (res.ok) {
        const data = await res.json();
        // 최신순 정렬
        setHistoryLogs(data.reverse());
      }
    } catch (err) {
      console.error("Failed to fetch history", err);
    }
  };

  const openHistory = () => {
    fetchHistory();
    setIsHistoryOpen(true);
  };

  const handleDownloadMarkdown = (log: HistoryEntry) => {
    // Save frontmatter-style metadata or just pure markdown.
    // Replace single newlines with double newlines to ensure markdown paragraph breaks
    const formattedBody = log.body.replace(/(?<!\n)\n(?!\n)/g, '\n\n');
    const markdownContent = `# ${log.title}\n\n${formattedBody}`;
    const blob = new Blob([markdownContent], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;

    // Create a safe, standard filename
    const safeTitle = log.title?.substring(0, 30).replace(/[/\\?%*:|"<>]/g, '-') || 'draft';
    link.download = `${safeTitle}.md`;

    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Call once to load initial settings when app mounts
  React.useEffect(() => {
    const loadSettings = async () => {
      try {
        const res = await fetch("http://localhost:3000/api/settings");
        if (res.ok) {
          const data = await res.json();
          // 서버 데이터가 있으면 서버 데이터 우선
          if (data && Object.keys(data).length > 0) {
            // States populate
            if (data.geminiApiKey) {
              setApiKeyInput(data.geminiApiKey);
              localStorage.setItem('gemini_api_key', data.geminiApiKey);
            }
            if (data.persona) {
              setPersonaInput(data.persona);
              setPersona(data.persona);
              localStorage.setItem('blog_persona', data.persona);
            }
            if (data.topTemplate !== undefined) {
              setTopTemplateInput(data.topTemplate);
              setTopTemplate(data.topTemplate);
              localStorage.setItem('blog_top_template', data.topTemplate);
            }
            if (data.bottomTemplate !== undefined) {
              setBottomTemplateInput(data.bottomTemplate);
              setBottomTemplate(data.bottomTemplate);
              localStorage.setItem('blog_bottom_template', data.bottomTemplate);
            }
            if (data.useTopSeparator !== undefined) {
              setUseTopSeparatorInput(data.useTopSeparator);
              setUseTopSeparator(data.useTopSeparator);
              localStorage.setItem('blog_use_top_sep', String(data.useTopSeparator));
            }
            if (data.useBottomSeparator !== undefined) {
              setUseBottomSeparatorInput(data.useBottomSeparator);
              setUseBottomSeparator(data.useBottomSeparator);
              localStorage.setItem('blog_use_bottom_sep', String(data.useBottomSeparator));
            }
            if (data.category) {
              setCategoryInput(data.category);
              setCategory(data.category);
              localStorage.setItem('blog_category', data.category);
            }
            if (data.templateMode) {
              setTemplateModeInput(data.templateMode);
              setTemplateMode(data.templateMode);
              localStorage.setItem('blog_template_mode', data.templateMode);
            }
            if (data.apiTier) {
              setApiTierInput(data.apiTier);
              setApiTier(data.apiTier);
              localStorage.setItem('api_tier', data.apiTier);
            }
            if (data.serperApiKey) {
              setSerperApiKeyInput(data.serperApiKey);
              setSerperApiKey(data.serperApiKey);
              localStorage.setItem('serper_api_key', data.serperApiKey);
            }
            if (data.requestDelay) {
              setRequestDelay(data.requestDelay);
              setRequestDelayInput(String(data.requestDelay / 1000));
              localStorage.setItem('blog_request_delay', String(data.requestDelay));
            }
            if (data.markdownFiles) {
              setMarkdownFilesInput(data.markdownFiles);
              setMarkdownFiles(data.markdownFiles);
            }
            if (data.customStylePrompt !== undefined) {
              setCustomStylePrompt(data.customStylePrompt);
              localStorage.setItem('custom_style_prompt', data.customStylePrompt);
            }
            if (data.searchPeriod) {
              setSearchPeriod(data.searchPeriod);
              setSearchPeriodInput(data.searchPeriod);
              localStorage.setItem('search_period', data.searchPeriod);
            }
            return;
          }
        }
      } catch (e) {
        console.error("Failed to load settings from server", e);
      }

      // 서버 연결 실패 시 기존의 Local Storage 폴백
      const savedPersona = localStorage.getItem('blog_persona') || '';
      const savedTop = localStorage.getItem('blog_top_template') || '';
      const savedBottom = localStorage.getItem('blog_bottom_template') || '';
      const savedTopSep = localStorage.getItem('blog_use_top_sep') !== 'false';
      const savedBottomSep = localStorage.getItem('blog_use_bottom_sep') !== 'false';
      const savedCategory = localStorage.getItem('blog_category') || 'IT/테크';
      const savedTemplateMode = (localStorage.getItem('blog_template_mode') as 'custom' | 'naver') || 'custom';

      setPersona(savedPersona);
      setTopTemplate(savedTop);
      setBottomTemplate(savedBottom);
      setUseTopSeparator(savedTopSep);
      setUseBottomSeparator(savedBottomSep);
      setCategory(savedCategory);
      setTemplateMode(savedTemplateMode);
      const savedTier = (localStorage.getItem('api_tier') as 'free' | 'paid') || 'free';
      setApiTier(savedTier);
      setApiTierInput(savedTier);
      const savedSerper = localStorage.getItem('serper_api_key') || '';
      setSerperApiKey(savedSerper);
      setSerperApiKeyInput(savedSerper);
      const savedStylePrompt = localStorage.getItem('custom_style_prompt') || '';
      setCustomStylePrompt(savedStylePrompt);
      const savedPeriod = (localStorage.getItem('search_period') as 'qdr:d' | 'qdr:w' | 'qdr:m') || 'qdr:w';
      setSearchPeriod(savedPeriod);
      setSearchPeriodInput(savedPeriod);
    };

    loadSettings();
  }, []);

  return (
    <div className="min-h-screen bg-[#f8f9fa] text-[#1a1a1a] font-sans selection:bg-emerald-100">
      <header className="sticky top-0 z-50 bg-white/80 backdrop-blur-md border-b border-gray-200 px-6 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 bg-emerald-500 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-200">
              <PenTool className="text-white w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-gray-900">네이버 블로그 자동화 AI</h1>
              <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">Full-Stack & Personal Optimization</p>
            </div>
          </div>
          <div className="flex items-center gap-6">
            <div className="hidden sm:flex items-center gap-4 text-sm font-medium text-gray-500">
              {apiTier === 'paid'
                ? <span className="flex items-center gap-1.5 text-blue-500 font-bold"><Search className="w-4 h-4" /> Real-time Search</span>
                : <span className="flex items-center gap-1.5 text-gray-400"><Search className="w-4 h-4" /> Free Mode</span>
              }
              <span className="flex items-center gap-1.5"><Sparkles className="w-4 h-4" /> SEO Optimized</span>
            </div>

            <button
              onClick={() => setIsGuideOpen(true)}
              className="p-2 text-gray-500 flex items-center gap-2 hover:text-emerald-600 hover:bg-emerald-50 rounded-full transition-colors focus:ring-2 focus:ring-emerald-500/20 outline-none font-bold text-sm"
              title="사용 가이드"
            >
              <HelpCircle className="w-5 h-5" />
              <span className="hidden sm:inline">사용 방법</span>
            </button>

            <button
              onClick={openHistory}
              className="p-2 text-gray-500 flex items-center gap-2 hover:text-emerald-600 hover:bg-emerald-50 rounded-full transition-colors focus:ring-2 focus:ring-emerald-500/20 outline-none font-bold text-sm bg-gray-50 px-4"
              title="과거 기록"
            >
              <History className="w-5 h-5" />
              <span className="hidden sm:inline">과거 기록</span>
            </button>

            <button
              onClick={openSettings}
              className="p-2 text-gray-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-full transition-colors focus:ring-2 focus:ring-emerald-500/20 outline-none"
              title="설정"
            >
              <Settings className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-12 space-y-12">
        <section className="text-center space-y-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="inline-block px-4 py-1.5 bg-emerald-50 text-emerald-600 rounded-full text-xs font-bold tracking-wider uppercase mb-2"
          >
            Mobile Readability Focused
          </motion.div>
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-4xl sm:text-5xl font-extrabold tracking-tight text-gray-900"
          >
            네이버 블로그<br />
            <span className="text-emerald-500">자동화 AI</span>
          </motion.h2>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="text-lg text-gray-600 max-w-2xl mx-auto"
          >
            마크다운 예시글을 분석하여 당신만의 고유한 블로그 양식을 그대로 재현합니다.<br />
            원하는 분량과 스타일을 자유롭게 설정해보세요.
          </motion.p>
        </section>

        <section className="bg-white rounded-3xl shadow-xl shadow-gray-200/50 border border-gray-100 p-8 space-y-8">
          <div className="space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-bold text-gray-700 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-500" /> 목표 분량 (전체 글자수)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      value={targetLength}
                      onChange={(e) => setTargetLength(Math.max(100, Math.min(5000, parseInt(e.target.value) || 0)))}
                      className="w-20 px-2 py-1 text-right border border-gray-200 rounded-lg text-sm font-bold text-emerald-600 focus:ring-2 focus:ring-emerald-500/20 outline-none"
                    />
                    <span className="text-gray-400 text-xs font-bold">자 내외</span>
                  </div>
                </div>
                <input
                  type="range"
                  min="300"
                  max="3000"
                  step="100"
                  value={targetLength}
                  onChange={(e) => setTargetLength(parseInt(e.target.value))}
                  className="w-full h-2 bg-gray-100 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                />
                <div className="flex justify-between text-[10px] text-gray-400 font-bold uppercase">
                  <span>Short (300)</span>
                  <span>Medium (1500)</span>
                  <span>Long (3000)</span>
                </div>
              </div>
              <div className="md:col-span-2 space-y-4">
                <div className="space-y-3">
                  <label className="text-sm font-bold text-gray-700 flex items-center justify-between">
                    <span className="flex items-center gap-2"><MessageSquare className="w-4 h-4 text-emerald-500" /> 배치 키워드 (여러 개 입력)</span>
                    <span className="text-xs text-gray-400 font-normal">최대 10개</span>
                  </label>

                  <div className="space-y-2">

                    {keywordInputs.map((kw, index) => (
                      <div key={index} className="flex items-center gap-2">
                        <div className="absolute left-4 top-5 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded-full bg-emerald-100 text-emerald-600 font-black text-[10px]">
                          {index + 1}
                        </div>
                        <div className="flex flex-col gap-2 w-full pl-12 pr-4 relative">
                          <input
                            type="text"
                            value={kw.keyword}
                            onChange={(e) => {
                              const newInputs = [...keywordInputs];
                              newInputs[index].keyword = e.target.value;
                              setKeywordInputs(newInputs);
                            }}
                            placeholder="추출할 키워드를 입력하세요 (예: 애플 발표 요약)"
                            className="w-full py-3 bg-white border border-gray-200 rounded-xl focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 outline-none transition-all text-sm font-medium placeholder:text-gray-400 shadow-sm px-4"
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && keywordInputs.length < 10 && index === keywordInputs.length - 1 && kw.keyword.trim() !== '') {
                                setKeywordInputs([...keywordInputs, { keyword: '', links: '' }]);
                              }
                            }}
                          />
                          <textarea
                            value={kw.links}
                            onChange={(e) => {
                              const newInputs = [...keywordInputs];
                              newInputs[index].links = e.target.value;
                              setKeywordInputs(newInputs);
                            }}
                            placeholder="이 키워드에 참고할 URL들을 입력하세요 (선택, 여러 개일 경우 줄바꿈으로 구분)"
                            className="w-full py-2 px-4 bg-gray-50 border border-gray-200 rounded-xl focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 outline-none transition-all text-sm placeholder:text-gray-400 min-h-[60px] resize-y"
                          />
                        </div>
                        {keywordInputs.length > 1 && (
                          <button
                            onClick={() => {
                              const newInputs = [...keywordInputs];
                              newInputs.splice(index, 1);
                              setKeywordInputs(newInputs);
                            }}
                            className="shrink-0 p-3 text-red-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition-colors border border-transparent hover:border-red-100 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                            title="삭제"
                          >
                            <X className="w-5 h-5" />
                          </button>
                        )}
                      </div>
                    ))}

                    {keywordInputs.length < 10 && (
                      <button
                        onClick={() => setKeywordInputs([...keywordInputs, { keyword: '', links: '' }])}
                        className="w-full py-3 mt-2 border-2 border-dashed border-gray-200 rounded-xl text-gray-500 font-bold text-sm flex items-center justify-center gap-2 hover:border-emerald-300 hover:text-emerald-600 hover:bg-emerald-50/50 transition-all focus:outline-none focus:ring-4 focus:ring-emerald-500/10"
                      >
                        <Plus className="w-4 h-4" />
                        키워드 추가하기 ({keywordInputs.length}/10)
                      </button>
                    )}
                  </div>

                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 flex flex-col gap-4">
            <button
              onClick={handleBatchProcess}
              disabled={isBatchProcessing || !keywordInputs.some(k => k.keyword.trim()) || Object.values(batchLogs).some(l => l.status === 'generating' || l.status === 'uploading' || l.status === 'rate_limit')}
              className={cn(
                "w-full py-5 rounded-2xl font-bold text-lg flex items-center justify-center gap-3 transition-all duration-300 shadow-lg",
                isBatchProcessing || !keywordInputs.some(k => k.keyword.trim())
                  ? "bg-gray-100 text-gray-400 cursor-not-allowed"
                  : "bg-emerald-500 text-white hover:bg-emerald-600 shadow-emerald-200 active:scale-[0.98]"
              )}
            >
              {isBatchProcessing ? (
                <>
                  <Loader2 className="w-6 h-6 animate-spin" />
                  배치 작업 진행 중...
                </>
              ) : (
                <>
                  <Sparkles className="w-6 h-6" />
                  멀티 키워드 자동 생성 및 임시저장
                </>
              )}
            </button>
          </div>
        </section>

        {error && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-red-50 border border-red-100 text-red-600 p-4 rounded-2xl text-center font-medium"
          >
            {error}
          </motion.div>
        )}

        <AnimatePresence>
          {batchLogs.length > 0 && (
            <motion.section
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="space-y-6"
            >
              <div className="flex items-center justify-between px-2">
                <h3 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                  <Check className="w-6 h-6 text-emerald-500" /> 순차 배치 작업 진행상황
                </h3>
              </div>

              <div className="bg-white rounded-3xl shadow-lg border border-gray-100 p-6 space-y-3">
                {batchLogs.map((log, index) => (
                  <div key={index} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 bg-gray-50 border border-gray-100 rounded-xl gap-2">
                    <span className="font-bold text-gray-800 flex items-center gap-2">
                      <span className="text-emerald-500 text-xs">{index + 1}.</span> {log.keyword}
                    </span>
                    <div className="flex items-center justify-end text-sm">
                      {log.status === 'pending' && <span className="text-gray-400 flex items-center gap-1"><Loader2 className="w-3 h-3" /> 대기 중</span>}
                      {log.status === 'generating' && <span className="text-blue-500 font-bold flex items-center gap-1"><Loader2 className="w-4 h-4 animate-spin" /> 원고 생성 중...</span>}
                      {log.status === 'generated' && <span className="text-emerald-500 font-bold flex items-center gap-1"><Check className="w-4 h-4" /> 1차 생성완료 (기록저장)</span>}
                      {log.status === 'rate_limit' && <span className="text-orange-500 font-bold flex items-center gap-1"><Loader2 className="w-4 h-4 animate-spin" /> {log.message}</span>}
                      {log.status === 'uploading' && <span className="text-purple-500 font-bold flex items-center gap-1"><Loader2 className="w-4 h-4 animate-spin" /> 네이버에 올리는 중...</span>}
                      {log.status === 'success' && <span className="text-indigo-600 font-bold flex items-center gap-1"><Check className="w-4 h-4" /> 업로드 완료</span>}
                      {log.status === 'error' && <span className="text-red-500 font-bold flex items-center gap-1"><X className="w-4 h-4" /> 실패: {log.message}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </main>

      <footer className="max-w-4xl mx-auto px-6 py-12 border-t border-gray-200 text-center">
        <p className="text-sm text-gray-400">
          © 2026 레우스. All rights reserved.
        </p>
      </footer>

      {/* Settings Modal */}
      <AnimatePresence>
        {isSettingsOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center px-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsSettingsOpen(false)}
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-gray-100 overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
                <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <Settings className="w-5 h-5 text-emerald-500" /> 환경 설정
                </h3>
                <button
                  onClick={() => setIsSettingsOpen(false)}
                  className="p-1 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Tabs */}
              <div className="flex px-6 pt-4 border-b border-gray-100 bg-white">
                {(['api', 'persona', 'template'] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setActiveSettingsTab(tab)}
                    className={cn(
                      "px-4 py-2 text-sm font-bold border-b-2 transition-colors",
                      activeSettingsTab === tab
                        ? "border-emerald-500 text-emerald-600"
                        : "border-transparent text-gray-400 hover:text-gray-600"
                    )}
                  >
                    {tab === 'api' ? 'API 설정' : tab === 'persona' ? '블로그 가이드' : '블로그 템플릿'}
                  </button>
                ))}
              </div>

              <div className="p-6 h-[400px] overflow-y-auto">
                <AnimatePresence mode="wait">
                  {activeSettingsTab === 'api' && (
                    <motion.div
                      key="api"
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 10 }}
                      className="space-y-4"
                    >
                      {/* API 플랜 선택 */}
                      <div className="space-y-2">
                        <label className="text-sm font-bold text-gray-700 block">API 플랜 유형</label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            onClick={() => setApiTierInput('free')}
                            className={cn(
                              "flex flex-col items-start p-3 rounded-xl border-2 transition-all text-left",
                              apiTierInput === 'free'
                                ? "border-emerald-500 bg-emerald-50"
                                : "border-gray-100 bg-gray-50 hover:border-emerald-200"
                            )}
                          >
                            <span className={cn("text-xs font-bold", apiTierInput === 'free' ? "text-emerald-700" : "text-gray-700")}>무료 (Free)</span>
                            <span className="text-[10px] text-gray-500 mt-0.5 leading-relaxed">Serper 검색 + Gemini 생성<br />무료 실시간 검색 반영</span>
                          </button>
                          <button
                            onClick={() => setApiTierInput('paid')}
                            className={cn(
                              "flex flex-col items-start p-3 rounded-xl border-2 transition-all text-left",
                              apiTierInput === 'paid'
                                ? "border-blue-500 bg-blue-50"
                                : "border-gray-100 bg-gray-50 hover:border-blue-200"
                            )}
                          >
                            <span className={cn("text-xs font-bold", apiTierInput === 'paid' ? "text-blue-700" : "text-gray-700")}>유료 (Paid)</span>
                            <span className="text-[10px] text-gray-500 mt-0.5 leading-relaxed">실시간 구글 검색 반영<br />최신 정보 기반 원고 생성</span>
                          </button>
                        </div>
                        {apiTierInput === 'free' && (
                          <p className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2 leading-relaxed">
                            Serper.dev API로 실시간 검색 후 결과를 Gemini에 전달해 원고를 작성합니다. Google Grounding을 사용하지 않아 429 오류가 발생하지 않습니다.
                          </p>
                        )}
                        {apiTierInput === 'paid' && (
                          <p className="text-[10px] text-blue-600 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2 leading-relaxed">
                            유료 플랜은 Google Search Grounding을 사용해 실시간 검색 결과를 원고에 반영합니다. Google AI Studio에서 결제 계정을 연결하세요.
                          </p>
                        )}
                      </div>

                      {apiTierInput === 'free' && (
                        <div className="space-y-1 pt-2">
                          <label className="text-sm font-bold text-gray-700 block">
                            Serper API Key <span className="text-emerald-600">(무료 검색)</span>
                          </label>
                          <p className="text-xs text-gray-500 mb-2">
                            Serper.dev에서 발급받은 API Key를 입력하세요. 월 2,500건 무료 제공됩니다.
                          </p>
                          <input
                            type="password"
                            value={serperApiKeyInput}
                            onChange={(e) => setSerperApiKeyInput(e.target.value)}
                            placeholder="serper API key..."
                            className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 outline-none transition-all font-mono text-sm"
                          />
                          <a href="https://serper.dev" target="_blank" rel="noreferrer" className="text-xs font-bold text-emerald-600 hover:text-emerald-700 flex items-center gap-1 w-fit mt-1">
                            Serper.dev 가입 및 API Key 발급 <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}

                      <label className="text-sm font-bold text-gray-700 block pt-2">
                        Gemini API Key
                      </label>
                      <p className="text-xs text-gray-500 mb-2">
                        본인의 Gemini API Key를 입력해주세요. 앱 내부에만 안전하게 저장됩니다.
                      </p>
                      <input
                        type="password"
                        value={apiKeyInput}
                        onChange={(e) => setApiKeyInput(e.target.value)}
                        placeholder="AIzaSy..."
                        className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 outline-none transition-all font-mono text-sm"
                      />
                      <div className="flex items-center gap-3 mt-2">
                        <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" className="text-xs font-bold text-emerald-600 hover:text-emerald-700 flex items-center gap-1 w-fit">
                          API Key 발급받기 <ExternalLink className="w-3 h-3" />
                        </a>
                        <button
                          onClick={handleApiTest}
                          disabled={apiTestStatus === 'testing'}
                          className="text-xs font-bold px-3 py-1.5 rounded-lg border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-600 transition-colors flex items-center gap-1 disabled:opacity-50"
                        >
                          {apiTestStatus === 'testing' ? <><Loader2 className="w-3 h-3 animate-spin" /> 테스트 중...</> : '연결 테스트'}
                        </button>
                      </div>
                      {apiTestStatus === 'ok' && (
                        <p className="text-xs text-emerald-600 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2 mt-1 flex items-center gap-1">
                          <Check className="w-3 h-3" /> {apiTestMessage}
                        </p>
                      )}
                      {apiTestStatus === 'error' && (
                        <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2 mt-1 flex items-center gap-1 break-all">
                          <X className="w-3 h-3 shrink-0" /> {apiTestMessage}
                        </p>
                      )}

                      {apiTierInput === 'free' && (
                        <div className="space-y-2 pt-2">
                          <label className="text-sm font-bold text-gray-700 block">뉴스 검색 기간</label>
                          <p className="text-xs text-gray-500">최신성과 정확도의 균형을 카테고리에 맞게 선택하세요.</p>
                          <div className="space-y-2">
                            {([
                              {
                                value: 'qdr:d' as const,
                                label: '1일 이내',
                                badge: '최신성 ↑  정확도 ↓',
                                badgeColor: 'bg-red-100 text-red-600',
                                desc: '오늘 터진 이슈, 속보',
                                examples: '스포츠 경기 결과, 연예 속보, 주가·코인 동향',
                              },
                              {
                                value: 'qdr:w' as const,
                                label: '1주일 이내',
                                badge: '균형 (기본값)',
                                badgeColor: 'bg-emerald-100 text-emerald-600',
                                desc: '대부분의 뉴스성 키워드에 적합',
                                examples: '스포츠, 정치, 경제, IT 신제품',
                              },
                              {
                                value: 'qdr:m' as const,
                                label: '1개월 이내',
                                badge: '최신성 ↓  정확도 ↑',
                                badgeColor: 'bg-blue-100 text-blue-600',
                                desc: '트렌드·리뷰·정보성 콘텐츠',
                                examples: '맛집, 여행지, 뷰티 리뷰, 건강 정보',
                              },
                            ] as const).map((opt) => (
                              <button
                                key={opt.value}
                                onClick={() => setSearchPeriodInput(opt.value)}
                                className={cn(
                                  "w-full text-left p-3 rounded-xl border-2 transition-all",
                                  searchPeriodInput === opt.value
                                    ? "border-emerald-500 bg-emerald-50"
                                    : "border-gray-100 bg-gray-50 hover:border-emerald-200"
                                )}
                              >
                                <div className="flex items-center justify-between mb-1">
                                  <span className="text-xs font-bold text-gray-800">{opt.label}</span>
                                  <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full", opt.badgeColor)}>{opt.badge}</span>
                                </div>
                                <p className="text-[11px] text-gray-500 leading-relaxed">추천: <span className="text-gray-600">{opt.examples}</span></p>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="pt-4">
                        <div className={cn(
                          "p-3 rounded-xl border flex items-center justify-between",
                          apiTierInput === 'paid' ? "bg-blue-50 border-blue-100" : "bg-emerald-50 border-emerald-100"
                        )}>
                          <div>
                            <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">사용 모델 (자동)</p>
                            <p className={cn("text-sm font-bold mt-0.5", apiTierInput === 'paid' ? "text-blue-700" : "text-emerald-700")}>
                              {apiTierInput === 'paid' ? 'Gemini 3 Flash Preview' : 'Gemini 3.1 Flash Lite Preview'}
                            </p>
                          </div>
                          <span className={cn(
                            "text-[10px] font-bold px-2 py-1 rounded-full",
                            apiTierInput === 'paid' ? "bg-blue-100 text-blue-600" : "bg-emerald-100 text-emerald-600"
                          )}>
                            {apiTierInput === 'paid' ? '구글 Grounding' : 'Serper 검색'}
                          </span>
                        </div>
                      </div>

                      <div className="pt-4 space-y-3">
                        <label className="text-sm font-bold text-gray-700 block gap-2">
                          AI 생성 간격 설정 (초)
                        </label>
                        <p className="text-xs text-gray-500 mb-2">
                          할당량 초과(429 에러) 방지를 위해 작업 간 대기 시간을 조절합니다.<br />
                          {apiTierInput === 'free'
                            ? <span className="text-amber-600 font-bold">무료 플랜은 10~30초 이상을 권장합니다.</span>
                            : <span className="text-blue-600 font-bold">유료 플랜은 3~5초로 설정해도 충분합니다.</span>
                          }
                        </p>
                        <div className="flex items-center gap-3">
                          <input
                            type="number"
                            min="1"
                            max="300"
                            value={requestDelayInput}
                            onChange={(e) => setRequestDelayInput(e.target.value)}
                            className="w-24 px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 outline-none transition-all text-sm font-bold text-emerald-600"
                          />
                          <span className="text-sm text-gray-500 font-medium">초 마다 작업 수행</span>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {activeSettingsTab === 'persona' && (
                    <motion.div
                      key="persona"
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 10 }}
                      className="space-y-6"
                    >
                      <div className="space-y-2">
                        <label className="text-sm font-bold text-gray-700 block gap-2">
                          <Layout className="w-4 h-4 text-emerald-500 inline mr-1" /> 기본 카테고리
                        </label>
                        <p className="text-xs text-gray-500 mb-2">항상 작성할 주요 카테고리를 하나 선택해두세요.</p>
                        <div className="flex flex-wrap gap-2">
                          {categories.map((cat) => (
                            <button
                              key={cat}
                              onClick={() => handleCategoryChange(cat)}
                              className={cn(
                                "px-3 py-1.5 rounded-full text-xs font-bold transition-all duration-200 border",
                                categoryInput === cat
                                  ? "bg-emerald-500 border-emerald-500 text-white shadow-md shadow-emerald-100"
                                  : "bg-gray-50 border-gray-200 text-gray-500 hover:border-emerald-200 hover:bg-emerald-50/50"
                              )}
                            >
                              {cat}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="text-sm font-bold text-gray-700 block">
                          블로그 가이드 (원고 내용 방향)
                        </label>
                        <p className="text-xs text-gray-500 mb-2">
                          어떤 블로거인지, 어떤 내용을 강조할지를 설명하세요. 양식(줄바꿈, 이모지 등)은 마크다운 파일이 담당합니다.
                        </p>
                        <textarea
                          value={personaInput}
                          onChange={(e) => setPersonaInput(e.target.value)}
                          placeholder={'예: "나는 스포츠 전문 블로거야. 경기 결과보다 선수 개인 스토리와 통계 데이터를 중심으로 독자들이 쉽게 이해할 수 있게 전달해야 해."'}
                          className="w-full h-[150px] px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 outline-none transition-all text-sm resize-none"
                        />
                      </div>

                      <div className="space-y-2">
                        <label className="text-sm font-bold text-gray-700 flex items-center justify-between">
                          <span className="flex items-center gap-2"><Upload className="w-4 h-4 text-emerald-500" /> 마크다운 예시글 첨부</span>
                          {markdownFilesInput.length > 0 && (
                            <button onClick={() => setMarkdownFilesInput([])} className="text-xs text-red-500 hover:text-red-700 font-bold hover:underline transition-colors focus:outline-none bg-transparent">모두 삭제</button>
                          )}
                        </label>
                        <p className="text-xs text-gray-500 mb-2">
                          .md 또는 .txt 파일을 최대 5개까지 업로드하세요. AI가 파일의 말투, 문장 구조, 줄바꿈 스타일을 학습해 동일한 양식으로 원고를 작성합니다.
                        </p>
                        <label className={cn(
                          "flex flex-col items-center justify-center w-full px-4 py-6 bg-gray-50 border-2 border-dashed rounded-xl transition-all cursor-pointer relative overflow-hidden",
                          markdownFilesInput.length > 0 ? "border-emerald-300 bg-emerald-50" : "border-gray-200 hover:bg-emerald-50 hover:border-emerald-300"
                        )}>
                          <input
                            type="file"
                            accept=".md,.txt,text/markdown,text/plain"
                            multiple
                            className="hidden"
                            onChange={(e) => {
                              const files = e.target.files;
                              if (!files || files.length === 0) return;
                              setIsExtractingStyle(true);
                              const toRead = Array.from(files).slice(0, Math.max(0, 5 - markdownFilesInput.length));
                              let loaded = 0;
                              const newFiles: { name: string; content: string }[] = [];
                              toRead.forEach(file => {
                                const reader = new FileReader();
                                reader.onloadend = () => {
                                  newFiles.push({ name: file.name, content: reader.result as string });
                                  loaded++;
                                  if (loaded === toRead.length) {
                                    const updatedFiles = [...markdownFilesInput, ...newFiles].slice(0, 5);
                                    setMarkdownFilesInput(updatedFiles);
                                    const allContent = updatedFiles.map(f => f.content).join('\n\n---\n\n');
                                    const extracted = analyzeMarkdownStyle(allContent);
                                    setStylePromptDraft(extracted);
                                    setIsExtractingStyle(false);
                                    setIsStyleModalOpen(true);
                                  }
                                };
                                reader.readAsText(file, 'utf-8');
                              });
                              e.target.value = '';
                            }}
                          />
                          {markdownFilesInput.length > 0 ? (
                            <div className="w-full space-y-2">
                              {markdownFilesInput.map((f, index) => (
                                <div key={index} className="flex items-center justify-between bg-white border border-gray-200 rounded-lg px-3 py-2">
                                  <span className="text-xs font-medium text-gray-700 truncate flex-1 mr-2">{f.name}</span>
                                  <span className="text-xs text-gray-400 mr-2 whitespace-nowrap">{f.content.length.toLocaleString()}자</span>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setMarkdownFilesInput(prev => prev.filter((_, i) => i !== index));
                                    }}
                                    className="bg-red-500 text-white rounded-full p-0.5 hover:bg-red-600 transition-colors flex-shrink-0"
                                    title="삭제"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ))}
                              {markdownFilesInput.length < 5 && (
                                <div className="flex items-center justify-center gap-2 py-2 text-emerald-500 text-xs font-medium">
                                  <Plus className="w-4 h-4" /> 파일 추가 ({markdownFilesInput.length}/5)
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="flex flex-col items-center gap-2 opacity-60">
                              <Upload className="w-6 h-6 text-gray-400" />
                              <span className="text-[12px] font-medium text-gray-500 text-center">
                                클릭하여 .md / .txt 파일 선택 (최대 5개)
                              </span>
                            </div>
                          )}
                        </label>
                        {isExtractingStyle && (
                          <div className="flex items-center gap-2 text-sm text-emerald-600 font-bold py-2 mt-1">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            블로그 양식 추출중...
                          </div>
                        )}
                        {customStylePrompt && !isExtractingStyle && (
                          <div className="mt-2 p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-emerald-600" />
                              <span className="text-xs font-bold text-emerald-700">블로그 양식 프롬프트 설정됨</span>
                            </div>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setStylePromptDraft(customStylePrompt);
                                setIsStyleModalOpen(true);
                              }}
                              className="text-xs font-bold text-emerald-600 hover:text-emerald-800 px-2 py-1 rounded-lg hover:bg-emerald-100 transition-colors"
                            >
                              수정
                            </button>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}

                  {activeSettingsTab === 'template' && (
                    <motion.div
                      key="template"
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 10 }}
                      className="space-y-6"
                    >
                      <div className="space-y-2">
                        <label className="text-sm font-bold text-gray-700 block gap-2">
                          적용 방식
                        </label>
                        <div className="flex gap-4">
                          <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                            <input
                              type="radio"
                              name="templateMode"
                              value="custom"
                              checked={templateModeInput === 'custom'}
                              onChange={() => setTemplateModeInput('custom')}
                              className="accent-emerald-500 w-4 h-4 cursor-pointer"
                            />
                            직접 작성 (인사말/마무리)
                          </label>
                          <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                            <input
                              type="radio"
                              name="templateMode"
                              value="naver"
                              checked={templateModeInput === 'naver'}
                              onChange={() => setTemplateModeInput('naver')}
                              className="accent-emerald-500 w-4 h-4 cursor-pointer"
                            />
                            네이버 템플릿 불러오기
                          </label>
                        </div>
                      </div>

                      {templateModeInput === 'naver' ? (
                        <div className="bg-emerald-50 border border-emerald-100 p-4 rounded-xl">
                          <p className="text-sm text-emerald-800 font-medium leading-relaxed">
                            네이버 블로그의 <b>[내 템플릿]</b>에서 <b>첫 번째 양식</b>을 자동으로 불러옵니다.<br /><br />
                            제목을 새롭게 변경한 뒤, 템플릿 본문 구조 내부에 있는 <b>[원고]</b>라는 텍스트를 찾아 지우고 생성된 AI 글을 작성합니다.
                          </p>
                        </div>
                      ) : (
                        <>
                          <div className="space-y-2">
                            <label className="text-sm font-bold text-gray-700 block">
                              [상단] 인사말 템플릿
                            </label>
                            <textarea
                              value={topTemplateInput}
                              onChange={(e) => setTopTemplateInput(e.target.value)}
                              placeholder={'안녕하세요! 매일 새로운 인사이트를 공유하는 OOO입니다.'}
                              className="w-full h-[80px] px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 outline-none transition-all text-sm resize-none"
                            />
                            <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer pt-1">
                              <div className={cn("w-5 h-5 rounded border flex items-center justify-center transition-colors", useTopSeparatorInput ? "bg-emerald-500 border-emerald-500" : "bg-white border-gray-300")}>
                                {useTopSeparatorInput && <Check className="w-3 h-3 text-white" />}
                              </div>
                              <input type="checkbox" className="hidden" checked={useTopSeparatorInput} onChange={(e) => setUseTopSeparatorInput(e.target.checked)} />
                              상단 멘트 직후 <b>[네이버 구분선]</b> 자동 삽입하기
                            </label>
                          </div>

                          <div className="py-2 flex items-center gap-4 opacity-50">
                            <div className="h-px bg-gray-300 flex-1"></div>
                            <span className="text-xs font-bold text-gray-500">이곳에 AI 본문이 생성됩니다</span>
                            <div className="h-px bg-gray-300 flex-1"></div>
                          </div>

                          <div className="space-y-2">
                            <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer pb-1">
                              <div className={cn("w-5 h-5 rounded border flex items-center justify-center transition-colors", useBottomSeparatorInput ? "bg-emerald-500 border-emerald-500" : "bg-white border-gray-300")}>
                                {useBottomSeparatorInput && <Check className="w-3 h-3 text-white" />}
                              </div>
                              <input type="checkbox" className="hidden" checked={useBottomSeparatorInput} onChange={(e) => setUseBottomSeparatorInput(e.target.checked)} />
                              하단 멘트 직전 <b>[네이버 구분선]</b> 자동 삽입하기
                            </label>
                            <label className="text-sm font-bold text-gray-700 block">
                              [하단] 마무리 템플릿
                            </label>
                            <textarea
                              value={bottomTemplateInput}
                              onChange={(e) => setBottomTemplateInput(e.target.value)}
                              placeholder={'오늘 준비한 소식은 여기까지입니다.\n공감과 댓글은 큰 힘이 됩니다! 서로이웃 환영합니다.'}
                              className="w-full h-[80px] px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 outline-none transition-all text-sm resize-none"
                            />
                          </div>
                        </>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="px-6 py-4 border-t border-gray-100 bg-gray-50/50 flex justify-end gap-3">
                <button
                  onClick={() => setIsSettingsOpen(false)}
                  className="px-5 py-2.5 rounded-xl font-bold text-gray-600 hover:bg-gray-200 transition-colors"
                >
                  취소
                </button>
                <button
                  onClick={saveSettings}
                  className="px-5 py-2.5 rounded-xl font-bold text-white bg-emerald-500 hover:bg-emerald-600 shadow-md shadow-emerald-200 transition-all active:scale-95"
                >
                  저장하기
                </button>
              </div>
            </motion.div>
          </div>
        )
        }
      </AnimatePresence >

      {/* 블로그 양식 프롬프트 확인/수정 모달 */}
      <AnimatePresence>
        {isStyleModalOpen && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center px-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-gray-100 overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
                <div>
                  <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-emerald-500" /> 블로그 양식 프롬프트 확인 및 수정
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">Gemini에 전달될 양식 지시문입니다. 직접 수정 후 저장하세요.</p>
                </div>
                <button
                  onClick={() => setIsStyleModalOpen(false)}
                  className="p-1 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6">
                <textarea
                  value={stylePromptDraft}
                  onChange={(e) => setStylePromptDraft(e.target.value)}
                  className="w-full h-[380px] px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 outline-none transition-all text-sm font-mono resize-none"
                  placeholder="마크다운 파일을 업로드하면 여기에 추출된 양식이 표시됩니다..."
                  spellCheck={false}
                />
                <p className="text-xs text-gray-400 mt-2">
                  원본 마크다운 예시 파일은 별도로 첨부됩니다. 위 지시문은 수치·규칙을 직접 수정할 수 있습니다.
                </p>
              </div>

              <div className="px-6 py-4 border-t border-gray-100 bg-gray-50/50 flex justify-end gap-3">
                <button
                  onClick={() => setIsStyleModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl font-bold text-gray-600 hover:bg-gray-200 transition-colors"
                >
                  취소
                </button>
                <button
                  onClick={async () => {
                    setCustomStylePrompt(stylePromptDraft);
                    localStorage.setItem('custom_style_prompt', stylePromptDraft);
                    try {
                      await fetch("http://localhost:3000/api/settings", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          geminiApiKey: localStorage.getItem('gemini_api_key') || '',
                          persona: localStorage.getItem('blog_persona') || '',
                          topTemplate: localStorage.getItem('blog_top_template') || '',
                          bottomTemplate: localStorage.getItem('blog_bottom_template') || '',
                          useTopSeparator: localStorage.getItem('blog_use_top_sep') !== 'false',
                          useBottomSeparator: localStorage.getItem('blog_use_bottom_sep') !== 'false',
                          category: localStorage.getItem('blog_category') || category,
                          templateMode: localStorage.getItem('blog_template_mode') || templateMode,
                          apiTier: localStorage.getItem('api_tier') || apiTier,
                          serperApiKey: localStorage.getItem('serper_api_key') || '',
                          requestDelay: requestDelay,
                          markdownFiles: markdownFilesInput.length > 0 ? markdownFilesInput : markdownFiles,
                          customStylePrompt: stylePromptDraft,
                        })
                      });
                    } catch (e) {
                      console.error("Failed to save style prompt to server", e);
                    }
                    setIsStyleModalOpen(false);
                  }}
                  className="px-5 py-2.5 rounded-xl font-bold text-white bg-emerald-500 hover:bg-emerald-600 shadow-md shadow-emerald-200 transition-all active:scale-95"
                >
                  저장하기
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isHistoryOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-gray-900/40 backdrop-blur-sm"
              onClick={() => setIsHistoryOpen(false)}
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-4xl bg-white rounded-3xl shadow-2xl flex flex-col overflow-hidden max-h-[85vh]"
            >
              <div className="px-6 py-5 border-b border-gray-100 flex items-center justify-between bg-white z-10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-600">
                    <History className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-xl font-extrabold text-gray-900">과거 생성 기록</h2>
                    <p className="text-xs text-gray-500 font-medium mt-0.5">이전에 작성된 블로그 원고들을 확인합니다.</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsHistoryOpen(false)}
                  className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 bg-gray-50 space-y-4">
                {historyLogs.length === 0 ? (
                  <div className="text-center py-20 text-gray-500 flex flex-col items-center">
                    <History className="w-12 h-12 text-gray-300 mb-4" />
                    <p className="font-bold">아직 생성된 기록이 없습니다.</p>
                    <p className="text-sm mt-1">새로운 원고를 생성하면 여기에 저장됩니다.</p>
                  </div>
                ) : (
                  historyLogs.map((log) => (
                    <div key={log.id} className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm flex flex-col gap-3">
                      <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-1 bg-emerald-50 text-emerald-600 text-[10px] font-bold uppercase tracking-wider rounded-lg">
                            키워드
                          </span>
                          <span className="text-sm font-bold text-gray-800">{log.keyword}</span>
                        </div>
                        <span className="text-xs text-gray-400 font-medium">
                          {new Date(log.created_at).toLocaleString('ko-KR')}
                        </span>
                      </div>

                      <div className="flex items-start justify-between">
                        <div className="space-y-1">
                          <h3 className="font-bold text-gray-900 text-lg leading-snug">{log.title}</h3>
                        </div>
                        <button
                          onClick={() => handleDownloadMarkdown(log)}
                          className="shrink-0 p-2 text-emerald-500 hover:text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                          title="마크다운 다운로드"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="relative mt-2">
                        <div className="max-h-[150px] overflow-y-auto text-sm text-gray-600 leading-relaxed bg-gray-50 p-4 rounded-xl border border-gray-100 whitespace-pre-wrap font-medium">
                          {log.body}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Guide Modal */}
      <AnimatePresence>
        {isGuideOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center px-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsGuideOpen(false)}
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="relative w-full max-w-3xl bg-white rounded-3xl shadow-2xl border border-gray-100 overflow-hidden"
            >
              <div className="px-6 py-5 border-b border-gray-100 flex items-center justify-between bg-emerald-500 text-white">
                <h3 className="text-xl font-bold flex items-center gap-2">
                  <HelpCircle className="w-6 h-6 text-white" /> 처음 시작하시는 분들을 위한 가이드
                </h3>
                <button
                  onClick={() => setIsGuideOpen(false)}
                  className="p-1 text-white/80 hover:text-white hover:bg-white/20 rounded-full transition-colors"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="p-6 h-[72vh] overflow-y-auto space-y-6 text-gray-700 text-sm">

                {/* 전체 흐름 요약 */}
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
                  <p className="font-extrabold text-emerald-700 mb-2 text-base">📋 전체 사용 흐름 (처음이라면 순서대로 따라하세요)</p>
                  <div className="flex flex-wrap gap-2 text-xs font-bold">
                    {['① 플랜 선택','② API 키 발급','③ 네이버 ID 입력','④ 문체 설정','⑤ 템플릿 설정','⑥ 키워드 입력','⑦ 자동 생성 시작'].map((s, i) => (
                      <span key={i} className="bg-emerald-100 text-emerald-700 px-3 py-1 rounded-full">{s}</span>
                    ))}
                  </div>
                </div>

                {/* Step 1 */}
                <section className="space-y-3">
                  <h4 className="text-base font-extrabold flex items-center gap-2 text-emerald-600 border-b border-emerald-100 pb-2">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500 text-white text-xs font-bold shrink-0">1</span>
                    플랜 선택 — 무료 vs 유료
                  </h4>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 space-y-1">
                      <p className="font-bold text-emerald-700">✅ 무료 플랜 (추천)</p>
                      <p className="text-xs text-gray-600 leading-relaxed">Serper.dev로 실시간 뉴스를 검색한 뒤, 기사 전문을 Gemini에 전달해 원고를 씁니다. 월 2,500건 무료. 429 할당량 오류가 없어 안정적입니다.</p>
                      <p className="text-[11px] text-emerald-600 font-bold">필요한 키: Serper API Key + Gemini API Key</p>
                    </div>
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 space-y-1">
                      <p className="font-bold text-blue-700">💳 유료 플랜</p>
                      <p className="text-xs text-gray-600 leading-relaxed">Google Search Grounding을 사용해 Gemini가 직접 실시간 검색을 수행합니다. Google AI Studio에서 결제 계정 연결이 필요합니다.</p>
                      <p className="text-[11px] text-blue-600 font-bold">필요한 키: Gemini API Key (결제 계정 연결)</p>
                    </div>
                  </div>
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-700">
                    💡 <strong>설정 방법:</strong> 우측 상단 톱니바퀴(⚙️) 클릭 → <strong>API 설정</strong> 탭 → 플랜 유형에서 선택
                  </div>
                </section>

                {/* Step 2 */}
                <section className="space-y-3">
                  <h4 className="text-base font-extrabold flex items-center gap-2 text-emerald-600 border-b border-emerald-100 pb-2">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500 text-white text-xs font-bold shrink-0">2</span>
                    API 키 발급 방법
                  </h4>

                  <div className="space-y-3">
                    <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 space-y-2">
                      <p className="font-bold text-gray-800">🔑 Gemini API Key 발급 (무료·유료 공통)</p>
                      <ol className="list-decimal pl-5 space-y-1 text-xs text-gray-600 leading-relaxed">
                        <li><strong>aistudio.google.com</strong> 접속 후 Google 계정으로 로그인</li>
                        <li>좌측 메뉴에서 <strong>"Get API key"</strong> 클릭</li>
                        <li><strong>"Create API key"</strong> 버튼 클릭</li>
                        <li>생성된 키(<code className="bg-gray-200 px-1 rounded text-[10px]">AIzaSy...</code>)를 복사해 설정에 붙여넣기</li>
                      </ol>
                      <div className="bg-red-50 border border-red-200 rounded-lg p-2 text-[11px] text-red-600">
                        ⚠️ <strong>주의:</strong> 유료 플랜은 해당 Google 계정에 <strong>결제 수단이 등록된 프로젝트</strong>의 API 키를 사용해야 합니다. 무료 계정 키로는 Google Search Grounding이 작동하지 않습니다.
                      </div>
                    </div>

                    <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 space-y-2">
                      <p className="font-bold text-gray-800">🔍 Serper API Key 발급 (무료 플랜 전용)</p>
                      <ol className="list-decimal pl-5 space-y-1 text-xs text-gray-600 leading-relaxed">
                        <li><strong>serper.dev</strong> 접속 후 이메일로 회원가입</li>
                        <li>이메일 인증 링크 클릭 (스팸함 확인)</li>
                        <li>로그인 후 <strong>Dashboard</strong>에서 API Key 확인</li>
                        <li>키(40자 내외)를 복사해 설정의 <strong>Serper API Key</strong> 입력란에 붙여넣기</li>
                      </ol>
                      <p className="text-[11px] text-emerald-600 font-bold">✅ 무료 플랜: 월 2,500건 제공 (블로그 원고 약 500개 생성 가능)</p>
                    </div>
                  </div>
                </section>

                {/* Step 3 */}
                <section className="space-y-3">
                  <h4 className="text-base font-extrabold flex items-center gap-2 text-emerald-600 border-b border-emerald-100 pb-2">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500 text-white text-xs font-bold shrink-0">3</span>
                    네이버 블로그 계정 연결
                  </h4>
                  <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 space-y-2">
                    <ol className="list-decimal pl-5 space-y-1 text-xs text-gray-600 leading-relaxed">
                      <li>설정 → <strong>API 설정</strong> 탭 하단에서 <strong>네이버 아이디</strong>와 <strong>비밀번호</strong>를 입력합니다.</li>
                      <li>저장 후 앱이 자동으로 네이버에 로그인해 임시저장 글을 올립니다.</li>
                    </ol>
                    <div className="bg-amber-50 border border-amber-200 rounded-lg p-2 text-[11px] text-amber-700">
                      💡 아이디/비밀번호는 앱 내부(로컬 파일)에만 저장되며 외부로 전송되지 않습니다. 네이버 2단계 인증이 켜져 있으면 해제해야 자동 로그인이 됩니다.
                    </div>
                  </div>
                </section>

                {/* Step 4 */}
                <section className="space-y-3">
                  <h4 className="text-base font-extrabold flex items-center gap-2 text-emerald-600 border-b border-emerald-100 pb-2">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500 text-white text-xs font-bold shrink-0">4</span>
                    블로그 가이드 & 양식 설정하기
                  </h4>
                  <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 space-y-3">
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-gray-700">📝 블로그 가이드 — 원고 내용 방향</p>
                      <p className="text-xs text-gray-600 leading-relaxed">설정 → <strong>블로그 가이드</strong> 탭에서 어떤 블로거인지, 어떤 내용을 강조할지 작성하세요.</p>
                      <div className="bg-white border border-gray-200 rounded-lg p-2 text-[11px] text-gray-500 font-mono leading-relaxed">
                        나는 스포츠 전문 블로거야.<br/>
                        경기 결과보다 선수 스토리와 데이터를 중심으로<br/>
                        독자가 쉽게 이해할 수 있게 전달해야 해.
                      </div>
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-emerald-700">📄 마크다운 파일 — 원고 양식 기준</p>
                      <p className="text-xs text-gray-600 leading-relaxed">실제 본인 블로그 글을 .md 또는 .txt 파일로 업로드하세요. AI가 줄바꿈·문장 길이·이모지·소제목 방식을 그대로 복제합니다. (최대 5개)</p>
                      <p className="text-[11px] text-emerald-600 font-bold">⚡ 양식은 가이드가 아닌 파일이 결정합니다. 가이드에 "한 줄 15자" 같은 형식 지시는 넣지 않아도 됩니다.</p>
                    </div>
                    <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 space-y-1">
                      <p className="text-xs font-bold text-emerald-700">✏️ 양식 프롬프트 확인 & 수정 (신규)</p>
                      <p className="text-xs text-gray-600 leading-relaxed">파일을 업로드하면 <strong>"블로그 양식 추출중..."</strong> 후 자동으로 Gemini에 전달될 양식 지시문이 팝업됩니다. 수치나 규칙을 직접 수정한 뒤 저장하면, 이후 모든 원고 생성에 해당 양식이 일관되게 적용됩니다.</p>
                      <p className="text-[11px] text-emerald-600">저장 후 재수정이 필요하면 설정 → 블로그 가이드 탭 하단의 <strong>[수정]</strong> 버튼을 누르세요.</p>
                    </div>
                  </div>
                </section>

                {/* Step 5 */}
                <section className="space-y-3">
                  <h4 className="text-base font-extrabold flex items-center gap-2 text-emerald-600 border-b border-emerald-100 pb-2">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500 text-white text-xs font-bold shrink-0">5</span>
                    블로그 템플릿 설정하기
                  </h4>
                  <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 space-y-2">
                    <p className="text-xs text-gray-600 leading-relaxed">설정 → <strong>블로그 템플릿</strong> 탭에서 두 가지 방식 중 선택합니다.</p>
                    <div className="space-y-2">
                      <div className="bg-white border border-gray-200 rounded-lg p-2">
                        <p className="font-bold text-xs text-gray-700">① 네이버 '내 템플릿' 사용 (권장)</p>
                        <p className="text-[11px] text-gray-500 leading-relaxed mt-1">네이버 블로그 → 글쓰기 → 내 템플릿에 저장된 첫 번째 템플릿을 불러옵니다.<br/><strong className="text-red-600">⚠️ 필수: 템플릿 안에 반드시 [원고] 라는 텍스트가 있어야 합니다.</strong> 앱이 해당 위치를 찾아 AI 원고로 교체합니다.</p>
                      </div>
                      <div className="bg-white border border-gray-200 rounded-lg p-2">
                        <p className="font-bold text-xs text-gray-700">② 수동 템플릿 직접 작성</p>
                        <p className="text-[11px] text-gray-500 leading-relaxed mt-1">글 위·아래에 고정으로 붙는 서두/마무리 문구를 직접 입력합니다. 구분선 자동 삽입 여부도 선택할 수 있습니다.</p>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Step 6 */}
                <section className="space-y-3">
                  <h4 className="text-base font-extrabold flex items-center gap-2 text-emerald-600 border-b border-emerald-100 pb-2">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500 text-white text-xs font-bold shrink-0">6</span>
                    키워드 입력하기
                  </h4>
                  <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 space-y-2">
                    <p className="text-xs text-gray-600 leading-relaxed">메인 화면에서 키워드를 입력합니다. <strong>최대 10개</strong>까지 한 번에 등록 가능합니다.</p>
                    <div className="space-y-1 text-[11px] text-gray-600 leading-relaxed">
                      <p><strong>📌 키워드 입력란:</strong> 원고 주제를 입력합니다. 예) <code className="bg-gray-200 px-1 rounded">WBC 미국 결승 진출</code></p>
                      <p><strong>🔗 참고 링크 입력란 (선택):</strong> 특정 기사나 URL을 직접 지정하고 싶을 때 입력합니다. 입력하지 않아도 무료 플랜은 Serper가 자동으로 관련 기사를 찾아줍니다.</p>
                      <p><strong>📏 목표 글자수:</strong> 상단 슬라이더로 원하는 원고 분량을 설정합니다. (기본값 1,500자)</p>
                      <p><strong>⏱️ 생성 간격:</strong> 설정 → API 설정 탭에서 조정. 무료 플랜 기본값 5초.</p>
                    </div>
                  </div>
                </section>

                {/* Step 7 */}
                <section className="space-y-3">
                  <h4 className="text-base font-extrabold flex items-center gap-2 text-emerald-600 border-b border-emerald-100 pb-2">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500 text-white text-xs font-bold shrink-0">7</span>
                    자동 생성 시작 및 진행 확인
                  </h4>
                  <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 space-y-2">
                    <p className="text-xs text-gray-600 leading-relaxed">키워드 입력 완료 후 하단의 <strong className="text-emerald-600">초록색 버튼 [멀티 키워드 자동 생성 및 임시저장]</strong>을 클릭하면 자동으로 시작됩니다.</p>
                    <div className="space-y-1 text-[11px] text-gray-600">
                      <p>진행 상황은 각 키워드 옆 상태 배지로 확인합니다:</p>
                      <div className="flex flex-wrap gap-2 mt-1">
                        {[
                          { label: '대기 중', color: 'bg-gray-100 text-gray-500' },
                          { label: '🔍 검색 중', color: 'bg-blue-100 text-blue-600' },
                          { label: '📰 크롤링 중', color: 'bg-purple-100 text-purple-600' },
                          { label: '✍️ 생성 중', color: 'bg-amber-100 text-amber-600' },
                          { label: '⬆️ 업로드 중', color: 'bg-orange-100 text-orange-600' },
                          { label: '✅ 완료', color: 'bg-emerald-100 text-emerald-600' },
                          { label: '❌ 오류', color: 'bg-red-100 text-red-600' },
                        ].map((s, i) => (
                          <span key={i} className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${s.color}`}>{s.label}</span>
                        ))}
                      </div>
                    </div>
                    <p className="text-[11px] text-gray-500 leading-relaxed">완료된 원고는 네이버 블로그 임시저장에 저장됩니다. 직접 들어가서 검토 후 발행하시면 됩니다.</p>
                  </div>
                </section>

                {/* 자주 묻는 오류 */}
                <section className="space-y-3">
                  <h4 className="text-base font-extrabold flex items-center gap-2 text-red-500 border-b border-red-100 pb-2">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-red-100 text-red-600 text-xs font-bold shrink-0">!</span>
                    자주 발생하는 오류 & 해결 방법
                  </h4>
                  <div className="space-y-2">
                    {[
                      {
                        q: '원고가 "대기 중"에서 멈춰요',
                        a: 'API 키가 설정되지 않았거나 인터넷 연결 문제입니다. 설정 → API 설정 탭에서 "연결 테스트" 버튼을 눌러 키가 정상인지 확인하세요.'
                      },
                      {
                        q: '키워드와 다른 내용의 원고가 생성돼요 (예: 결승 키워드인데 8강 내용)',
                        a: '무료 플랜에서 Serper 검색이 오래된 기사를 가져온 경우입니다. 현재는 최근 1주일 뉴스만 검색하도록 개선되어 있습니다. 그래도 문제가 생기면 참고 링크 입력란에 직접 최신 기사 URL을 붙여넣으세요.'
                      },
                      {
                        q: '429 할당량 초과 오류가 발생해요',
                        a: '무료 플랜의 경우 Serper API 키가 입력되어 있으면 이 오류가 거의 발생하지 않습니다. 유료 플랜은 Google AI Studio에서 결제 계정 연결 여부를 확인하세요.'
                      },
                      {
                        q: '네이버 업로드가 안 돼요',
                        a: '앱 최초 실행 시 자동으로 브라우저가 열립니다. 네이버 로그인이 필요하면 직접 로그인하세요. 2단계 인증이 켜져 있으면 해제해야 하며, 네이버 보안 설정에서 "해외 로그인 허용"이 필요할 수 있습니다.'
                      },
                      {
                        q: 'Serper API 키 발급 후 바로 403 오류가 떠요',
                        a: 'serper.dev 가입 후 이메일 인증을 완료해야 키가 활성화됩니다. 스팸함도 확인해보세요.'
                      },
                      {
                        q: '원고 내용이 너무 구체적이지 않아요',
                        a: '무료 플랜에서 Serper API 키가 입력되어 있는지 확인하세요. 키가 없으면 실시간 검색 없이 Gemini가 일반 지식만으로 글을 씁니다. 키가 있어도 검색 결과가 부족하면 키워드 옆 참고 링크에 관련 기사 URL을 직접 넣어보세요.'
                      },
                      {
                        q: '블로그 양식이 원하는 대로 반영이 안 돼요',
                        a: '설정 → 블로그 가이드 탭에서 [수정] 버튼을 눌러 양식 프롬프트를 직접 편집하세요. 줄 길이, 이모지 사용, 소제목 방식 등 수치를 원하는 대로 조정한 뒤 저장하면 다음 생성부터 바로 적용됩니다.'
                      },
                    ].map((item, i) => (
                      <div key={i} className="bg-white border border-gray-200 rounded-xl p-3">
                        <p className="font-bold text-xs text-red-600 mb-1">Q. {item.q}</p>
                        <p className="text-[11px] text-gray-600 leading-relaxed">A. {item.a}</p>
                      </div>
                    ))}
                  </div>
                </section>

              </div>

              <div className="p-6 border-t border-gray-100 bg-gray-50 flex justify-end">
                <button
                  onClick={() => setIsGuideOpen(false)}
                  className="px-6 py-2 bg-emerald-500 text-white rounded-xl font-bold hover:bg-emerald-600 transition-colors shadow-sm focus:ring-4 focus:ring-emerald-500/20"
                >
                  시작하기
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div >
  );
}
