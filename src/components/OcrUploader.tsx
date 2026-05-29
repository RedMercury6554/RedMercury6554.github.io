import React, { useState } from "react";
import { Upload, AlertCircle, Check, Loader2, Sparkles, Plus, Minus, Info } from "lucide-react";
import { motion } from "motion/react";
import { Card } from "../types";

interface OcrUploaderProps {
  onSuccess: () => void;
  cards: Card[];
  currentUserId: string;
  inventories: { [userId: string]: { [cardId: string]: { quantity: number; wanted: boolean } } };
  onUpdateInventory: (targetUserId: string, cardId: string, quantity: number, wanted: boolean) => Promise<void>;
}

// Preset samples for easy simulation
const MOCK_PRESETS = [
  {
    name: "第一季：粉紅海豚(5⭐)",
    img: "🐬",
    base64: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    matchedName: "粉紅海豚"
  },
  {
    name: "第一季：大王烏賊(5⭐金卡)",
    img: "🦑",
    base64: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    matchedName: "巨型大王烏賊"
  },
  {
    name: "第二季：太空奇幻狗(3⭐)",
    img: "🐕‍🚀",
    base64: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    matchedName: "太空奇幻狗"
  },
  {
    name: "第三季：獨角獸精靈(5⭐金卡)",
    img: "🦄",
    base64: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    matchedName: "獨角獸精靈"
  }
];

export default function OcrUploader({
  onSuccess,
  cards,
  currentUserId,
  inventories,
  onUpdateInventory
}: OcrUploaderProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorString, setErrorString] = useState<string | null>(null);
  const [scanningStatus, setScanningStatus] = useState<string>("");

  // Extracted card outcome data
  const [detectedCard, setDetectedCard] = useState<{
    cardName: string;
    rarity: number;
    isGold: boolean;
    cardId: string | null;
  } | null>(null);

  const [quantityToAdd, setQuantityToAdd] = useState<number>(1);
  const [isWantedSetting, setIsWantedSetting] = useState<boolean>(false);

  // Read actual file logic
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processFile(file);
  };

  const processFile = (file: File) => {
    if (!file.type.startsWith("image/")) {
      setErrorString("請選擇正確的圖片檔案格式（PNG/JPG/JPEG）");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setImageBase64(reader.result as string);
      setErrorString(null);
      triggerOcr(reader.result as string, file.type);
    };
    reader.onerror = () => {
      setErrorString("讀取檔案時發生錯誤。");
    };
    reader.readAsDataURL(file);
  };

  // Trigger actual API Scanner
  const triggerOcr = async (base64Str: string, mimeType: string) => {
    setLoading(true);
    setStep(2);
    setScanningStatus("AI 影像載入中...");
    
    // Simulate smart statuses sequentially for nicer UI pacing
    const interval = setInterval(() => {
      const statuses = [
        "正在辨識天天玩樂園卡片外框...",
        "正在擷取圖片文字細節...",
        "正在對比系統卡牌圖鑑資料庫中...",
        "比對完成，正在生成 JSON 分析簡報..."
      ];
      setScanningStatus(statuses[Math.floor(Math.random() * statuses.length)]);
    }, 1200);

    try {
      const resp = await fetch("/api/ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: base64Str,
          mimeType: mimeType
        })
      });

      clearInterval(interval);
      const data = await resp.json();

      if (!resp.ok) {
        throw new Error(data.error || "未知辨識失敗");
      }

      setDetectedCard(data.detected);
      setStep(3);
    } catch (err: any) {
      clearInterval(interval);
      setErrorString(err.message || "系統辨識發生錯誤，請重試或提供清晰無切割截圖。");
      setStep(1);
    } finally {
      setLoading(false);
    }
  };

  // Trigger simulation presets
  const selectPreset = (preset: typeof MOCK_PRESETS[0]) => {
    setImageBase64(preset.base64);
    // Find the actual card in database for pre-populating mock
    const actualCard = cards.find((c) => c.name === preset.matchedName);
    if (actualCard) {
      setDetectedCard({
        cardName: actualCard.name,
        rarity: actualCard.rarity,
        isGold: actualCard.isGold,
        cardId: actualCard.id
      });
      // We also do a tiny mock sleep to show scanning animation
      setLoading(true);
      setStep(2);
      setScanningStatus("正在載入範例預設快照並模擬比對...");
      setTimeout(() => {
        setLoading(false);
        setStep(3);
      }, 1000);
    } else {
      setErrorString("系統無法在卡牌資料庫中找到該預設卡片。");
    }
  };

  // Confirm changes to inventory (FR-403)
  const handleConfirmAdd = async () => {
    if (!detectedCard || !detectedCard.cardId) {
      setErrorString("很抱歉，此卡片在系統圖鑑未比對成功，請管理員於圖鑑頁面先建立此卡片資料。");
      return;
    }

    try {
      setLoading(true);
      const currentQty = inventories[currentUserId]?.[detectedCard.cardId]?.quantity || 0;
      await onUpdateInventory(currentUserId, detectedCard.cardId, currentQty + quantityToAdd, isWantedSetting);

      // Succeeded! Reset and trigger callback
      resetState();
      onSuccess();
    } catch (err: any) {
      setErrorString(err.message);
    } finally {
      setLoading(false);
    }
  };

  const resetState = () => {
    setStep(1);
    setImageBase64(null);
    setDetectedCard(null);
    setErrorString(null);
    setQuantityToAdd(1);
    setIsWantedSetting(false);
  };

  return (
    <div id="ocr-uploader-wrapper" className="bg-white border-4 border-[#023047] rounded-3xl p-6 shadow-[4px_4px_0_0_#023047]">
      <div className="flex items-center justify-between mb-4 pb-3 border-b-2 border-[#023047]/10">
        <h3 className="font-black text-[#023047] flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-[#FB8500]" />
          智慧 AI 卡牌辨識 
        </h3>
        <span className="text-xs px-2.5 py-1 rounded-full bg-[#FFB703] border-2 border-[#023047] text-[#023047] font-black shadow-sm">
          Gemini 3.5 核心
        </span>
      </div>

      {errorString && (
        <div className="p-3 mb-4 rounded-xl bg-red-50 text-red-705 text-xs flex items-start gap-2 border-2 border-red-500 font-bold">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-black">錯誤提示</p>
            <p>{errorString}</p>
          </div>
        </div>
      )}

      {/* Step 1: Upload or Choose presets */}
      {step === 1 && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
          <p className="text-xs text-[#023047]/80 leading-relaxed font-bold">
            上傳您的「天天玩樂園」遊戲卡牌背包或抽取截圖，AI 模型將對文字和插畫框架進行深度匹配，自動幫您增加卡牌持有數量或加入缺卡設定。
          </p>

          <label className="border-4 border-dashed border-[#219EBC]/40 hover:border-[#FB8500] transition-colors rounded-3xl p-8 flex flex-col items-center justify-center text-center cursor-pointer bg-[#F0F7FF] hover:bg-white group">
            <input type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
            <Upload className="w-10 h-10 text-[#219EBC] group-hover:text-[#FB8500] transition-colors mb-2" />
            <span className="text-sm font-black text-[#023047]">點擊此處或拖曳圖片上傳</span>
            <span className="text-xs text-[#023047]/50 mt-1 font-bold">支援 PNG, JPG (單次最高 10MB)</span>
          </label>

          <div className="border-t-2 border-[#023047]/10 pt-4">
            <span className="text-xs font-black text-[#023047] block mb-2">快速體驗 AI 辨識？點此載入遊戲預設樣板：</span>
            <div className="grid grid-cols-2 gap-2">
              {MOCK_PRESETS.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => selectPreset(p)}
                  className="p-2.5 border-2 border-[#023047] bg-white hover:bg-[#FFE8A3] rounded-2xl flex items-center gap-2 text-left text-xs transition-all text-[#023047] cursor-pointer font-black shadow-[2px_2px_0_0_#023047]"
                >
                  <span className="text-xl" role="img" aria-label="Preset item">{p.img}</span>
                  <span className="truncate">{p.name}</span>
                </button>
              ))}
            </div>
          </div>
        </motion.div>
      )}

      {/* Step 2: Analysis loading state */}
      {step === 2 && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="py-8 flex flex-col items-center justify-center text-center">
          <Loader2 className="w-12 h-12 text-[#219EBC] animate-spin mb-3" />
          <h4 className="font-black text-[#023047] text-sm mb-1">正在透過 Google Vision 辨識中...</h4>
          <p className="text-xs text-[#023047]/60 mb-3 max-w-sm px-6 font-bold">{scanningStatus}</p>
          <div className="w-48 h-2 bg-[#F0F7FF] border-2 border-[#023047] rounded-full overflow-hidden">
            <div className="h-full bg-[#FB8500] rounded-full animate-pulse" style={{ width: "70%" }}></div>
          </div>
        </motion.div>
      )}

      {/* Step 3: Confirmation Result (FR-404) */}
      {step === 3 && detectedCard && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
          <div className="p-4 bg-[#F0F7FF] border-2 border-[#023047] rounded-2xl space-y-3 shadow-[2px_2px_0_0_#023047]">
            <div className="flex items-center justify-between border-b-2 border-[#023047]/10 pb-2 font-black">
              <span className="text-xs text-[#219EBC]">✨ AI 辨識匹配結果</span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full border border-[#023047] ${detectedCard.cardId ? "bg-emerald-100 text-[#023047]" : "bg-orange-100 text-[#023047]"}`}>
                {detectedCard.cardId ? "圖鑑已對比成功" : "對比失敗 (手動輸入)"}
              </span>
            </div>

            <div className="flex items-center gap-4">
              <div className="w-16 h-16 bg-white border-2 border-[#023047] rounded-2xl flex items-center justify-center text-4xl shadow-inner">
                {cards.find((c) => c.id === detectedCard.cardId)?.imageUrl || "🎁"}
              </div>
              <div className="flex-1 min-w-0 font-bold">
                <h4 className="font-black text-[#023047] text-base py-0.5 truncate">{detectedCard.cardName}</h4>
                <div className="flex items-center gap-2 mt-1">
                  <div className="flex gap-0.5 font-black text-[#FB8500]">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <span key={i} className={`text-xs ${i < detectedCard.rarity ? "text-[#FB8500]" : "text-gray-200"}`}>
                        ★
                      </span>
                    ))}
                  </div>
                  {detectedCard.isGold && (
                    <span className="text-[10px] bg-[#FFB703] border border-[#023047] text-[#023047] font-black px-1.5 py-0.2 rounded">
                      不可贈送之金卡
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Config add values */}
          <div className="space-y-3 font-bold text-[#023047]">
            <div className="flex items-center justify-between">
              <label className="text-xs font-black">調整匯入增加數量：</label>
              <div className="flex items-center bg-[#F0F7FF] border-2 border-[#023047] rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={() => setQuantityToAdd(Math.max(1, quantityToAdd - 1))}
                  className="p-1 px-2.5 hover:bg-[#FFE8A3] text-[#023047] font-black text-sm cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="px-3 font-black text-xs text-[#023047] border-x-2 border-[#023047] bg-white">{quantityToAdd}</span>
                <button
                  type="button"
                  onClick={() => setQuantityToAdd(quantityToAdd + 1)}
                  className="p-1 px-2.5 hover:bg-[#FFE8A3] text-[#023047] font-black text-sm cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <label className="text-xs font-black block">設為我的缺少卡牌 (Wanted)？</label>
                <span className="text-[10px] text-[#023047]/50 block">如果勾選，其他好友玩家可以看到您缺少此卡</span>
              </div>
              <input
                type="checkbox"
                checked={isWantedSetting}
                onChange={(e) => setIsWantedSetting(e.target.checked)}
                className="w-4 h-4 text-[#FB8500] border-2 border-[#023047] rounded focus:ring-[#FB8500] cursor-pointer accent-[#FB8500]"
              />
            </div>
          </div>

          <div className="flex gap-2 border-t-2 border-[#023047]/10 pt-3 font-black">
            <button
              type="button"
              onClick={resetState}
              className="flex-1 py-2 px-3 bg-white border-2 border-[#023047] hover:bg-[#F0F7FF] text-[#023047] rounded-xl text-xs font-black cursor-pointer transition-colors"
            >
              重新辨識
            </button>
            <button
              type="button"
              onClick={handleConfirmAdd}
              disabled={loading}
              className="flex-1 py-2 px-3 bg-[#FB8500] hover:bg-[#FFB703] text-white hover:text-[#023047] border-2 border-[#023047] font-black rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-all shadow-[2px_2px_0_0_#023047]"
            >
              {loading && <Loader2 className="w-3 h-3 animate-spin" />}
              確認新增庫存
            </button>
          </div>
        </motion.div>
      )}

      {/* Safety explanation info footer */}
      <div className="mt-4 p-3 bg-[#FFE8A3]/20 rounded-2xl border-2 border-[#023047] flex gap-2 items-start text-[10px] text-[#023047] leading-relaxed shadow-sm">
        <Info className="w-3.5 h-3.5 text-[#FB8500] shrink-0 mt-0.5" />
        <p className="font-bold">
          天天玩樂園卡包截圖之最優辨識角度：包含「卡片正中央圖案、星星完整星級與無任何遮蓋遮擋狀態」。若辨識失敗可以選擇內置預設範例進行體驗。
        </p>
      </div>
    </div>
  );
}
