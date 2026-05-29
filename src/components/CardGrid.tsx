import React, { useState, useEffect } from "react";
import { Search, Grid, List, Plus, Minus, Info, ClipboardList, HelpCircle, Check, ShieldAlert, Sparkles, ChevronDown, ChevronUp } from "lucide-react";
import { Card, User } from "../types";
import { createCard, writeAuditLog } from "../lib/firebaseService";

interface CardGridProps {
  cards: Card[];
  inventories: { [userId: string]: { [cardId: string]: { quantity: number; wanted: boolean } } };
  friends: User[];
  currentUser: User;
  onUpdateInventory: (targetUserId: string, cardId: string, quantity: number, wanted: boolean) => void;
}

export default function CardGrid({
  cards,
  inventories,
  friends,
  currentUser,
  onUpdateInventory
}: CardGridProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedSeason, setSelectedSeason] = useState<string>("全部");
  const [selectedRarity, setSelectedRarity] = useState<number | "全部">("全部");
  const [selectedCategory, setSelectedCategory] = useState<string>("全部");
  const [selectedCard, setSelectedCard] = useState<Card | null>(null);
  
  // Administrator tools states
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);
  const [newCardName, setNewCardName] = useState("");
  const [newCardSeason, setNewCardSeason] = useState("第一季：陽光夏日");
  const [newCardCategory, setNewCardCategory] = useState("海洋家族");
  const [isCustomSeason, setIsCustomSeason] = useState(false);
  const [customSeasonText, setCustomSeasonText] = useState("");
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [customCategoryText, setCustomCategoryText] = useState("");
  const [newCardRarity, setNewCardRarity] = useState(3);
  const [newCardIsGold, setNewCardIsGold] = useState(false);
  const [newCardImageUrl, setNewCardImageUrl] = useState("🎁");
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminSuccess, setAdminSuccess] = useState<string | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);
  
  // Grid vs list layout
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [filterType, setFilterType] = useState<"all" | "missing" | "duplicates">("all");

  // Initialize selected card to the first one once populated
  useEffect(() => {
    if (cards.length > 0 && !selectedCard) {
      setSelectedCard(cards[0]);
    }
  }, [cards, selectedCard]);

  const activeInv = inventories[currentUser.id] || {};

  // Dynamically extract seasons and categories from system cards to support freshly added types
  const SEASONS = ["全部", ...Array.from(new Set([
    "第一季：陽光夏日", "第二季：太空之旅", "第三季：森林探險",
    ...cards.map(c => c.season).filter(Boolean)
  ])).sort()];
  
  const CATEGORIES = ["全部", ...Array.from(new Set([
    "海洋家族", "太空冒險", "狂野動物",
    ...cards.map(c => c.category).filter(Boolean)
  ])).sort()];

  // Filter cards
  const filteredCards = cards.filter((card) => {
    const matchesSearch = card.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          card.category.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesSeason = selectedSeason === "全部" || card.season === selectedSeason;
    const matchesRarity = selectedRarity === "全部" || card.rarity === selectedRarity;
    const matchesCategory = selectedCategory === "全部" || card.category === selectedCategory;

    const userCard = activeInv[card.id] || { quantity: 0, wanted: false };
    const matchesFilterType = 
      filterType === "all" ||
      (filterType === "missing" && (userCard.quantity === 0 || userCard.wanted)) ||
      (filterType === "duplicates" && userCard.quantity > 1);

    return matchesSearch && matchesSeason && matchesRarity && matchesCategory && matchesFilterType;
  });

  // Calculate statistics
  const totalCards = cards.length;
  const ownedCount = cards.filter((c) => (activeInv[c.id]?.quantity || 0) > 0).length;
  const percentage = totalCards > 0 ? Math.round((ownedCount / totalCards) * 100) : 0;

  // Sorting
  const sortedCards = [...filteredCards].sort((a, b) => b.rarity - a.rarity);

  const handleQtyChange = (cardId: string, delta: number) => {
    const current = activeInv[cardId] || { quantity: 0, wanted: false };
    const nextQty = Math.max(0, current.quantity + delta);
    onUpdateInventory(currentUser.id, cardId, nextQty, current.wanted);
  };

  const handleWantedToggle = (cardId: string) => {
    const current = activeInv[cardId] || { quantity: 0, wanted: false };
    onUpdateInventory(currentUser.id, cardId, current.quantity, !current.wanted);
  };

  const handleCreateNewCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCardName.trim()) {
      setAdminError("卡片名稱不可為空！");
      return;
    }

    const finalSeason = isCustomSeason ? customSeasonText.trim() : newCardSeason;
    if (!finalSeason) {
      setAdminError("請選擇或輸入賽季分類分類名稱！");
      return;
    }

    const finalCategory = isCustomCategory ? customCategoryText.trim() : newCardCategory;
    if (!finalCategory) {
      setAdminError("請選擇或輸入主題/分類名稱！");
      return;
    }

    setAdminLoading(true);
    setAdminError(null);
    setAdminSuccess(null);
    try {
      await createCard(
        newCardName,
        newCardRarity,
        newCardIsGold,
        newCardImageUrl || "🎁",
        finalSeason,
        finalCategory
      );
      
      try {
        await writeAuditLog(
          currentUser.id,
          currentUser.displayName,
          "system",
          "系統圖鑑",
          null,
          `新增卡牌「${newCardName}」至系統圖鑑 (賽季: ${finalSeason}, 主題: ${finalCategory})`,
          "exchange",
          0
        );
      } catch (logErr) {
        console.error("Failed to write audit log for card creation:", logErr);
      }

      setAdminSuccess(`✨ 成功將卡片 [${newCardName}] 新增至系統圖鑑中！已極速同步至雲端。`);
      setNewCardName("");
      if (isCustomSeason) {
        setNewCardSeason(finalSeason);
        setIsCustomSeason(false);
        setCustomSeasonText("");
      }
      if (isCustomCategory) {
        setNewCardCategory(finalCategory);
        setIsCustomCategory(false);
        setCustomCategoryText("");
      }
    } catch (err: any) {
      setAdminError(err.message || "新增失敗");
    } finally {
      setAdminLoading(false);
    }
  };

  return (
    <div id="cardbook-container" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      
      {/* LEFT SECTION: FILTERS & CARD GRID CATALOGUE */}
      <div className="lg:col-span-8 space-y-4">
        
        {/* Statistics progress bar card */}
        <div className="bg-white border-4 border-[#023047] rounded-3xl p-5 shadow-[4px_4px_0_0_#023047]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
            <div>
              <h3 className="font-black text-[#023047] text-base flex items-center gap-1.5">
                <span>我的收集冊進度</span>
              </h3>
              <p className="text-xs text-[#023047]/70 mt-0.5 font-bold">
                目前持有的卡牌比率與缺卡總結，持續與好友交換填滿圖鑑吧！
              </p>
            </div>
            <div className="text-right">
              <span className="text-lg font-black text-[#FB8500]">{ownedCount}</span>
              <span className="text-xs text-[#023047]/60 font-black"> / {totalCards} 張</span>
              <span className="ml-2 font-black text-xs px-2.5 py-1 rounded-full bg-[#FFB703] border-2 border-[#023047] text-[#023047] shadow-sm">
                {percentage}%
              </span>
            </div>
          </div>
          
          <div className="w-full bg-[#F0F7FF] border-3 border-[#023047] h-5 rounded-full overflow-hidden relative shadow-inner">
            <div 
              className="bg-[#219EBC] h-full rounded-full transition-all duration-500 ease-out border-r-2 border-[#023047]"
              style={{ width: `${percentage}%` }}
            ></div>
          </div>
        </div>

        {/* Admin Card Builder Widget */}
        {(currentUser.role === 'admin' || currentUser.role === 'vice_admin' || currentUser.email === 'eggrollpyparty@gmail.com') && (
          <div className="bg-[#FFE8A3]/10 border-4 border-[#023047] rounded-3xl p-5 shadow-[4px_4px_0_0_#023047] space-y-3 font-bold text-[#023047]">
            <div 
              className="flex items-center justify-between cursor-pointer"
              onClick={() => setIsAdminPanelOpen(!isAdminPanelOpen)}
            >
              <h4 className="text-xs font-black flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#FB8500]" />
                🛠️ 管理者特權：新增天天卡牌到系統圖鑑
              </h4>
              <button type="button" className="text-[#023047] hover:text-[#FB8500]">
                {isAdminPanelOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>

            {isAdminPanelOpen && (
              <form onSubmit={handleCreateNewCard} className="space-y-4 pt-2.5 text-xs border-t-2 border-[#023047]/10">
                {adminSuccess && (
                  <p className="p-2.5 bg-emerald-50 border-2 border-emerald-550 text-emerald-800 rounded-xl">
                    {adminSuccess}
                  </p>
                )}
                {adminError && (
                  <p className="p-2.5 bg-red-50 border-2 border-red-550 text-red-700 rounded-xl">
                    {adminError}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] block">卡片名稱：</label>
                    <input 
                      type="text" 
                      value={newCardName}
                      onChange={(e) => setNewCardName(e.target.value)}
                      placeholder="e.g. 黃金獨角仙, 閃光飛碟..."
                      className="w-full p-2 border-2 border-[#023047] rounded-lg bg-white outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] block">賽季分類：</label>
                    <select 
                      value={isCustomSeason ? "CUSTOM" : newCardSeason}
                      onChange={(e) => {
                        if (e.target.value === "CUSTOM") {
                          setIsCustomSeason(true);
                        } else {
                          setIsCustomSeason(false);
                          setNewCardSeason(e.target.value);
                        }
                      }}
                      className="w-full p-2 border-2 border-[#023047] rounded-lg bg-white"
                    >
                      {SEASONS.filter(s => s !== "全部").map(s => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                      <option value="CUSTOM">➕ 新增自定義賽季分類...</option>
                    </select>
                    {isCustomSeason && (
                      <input 
                        type="text"
                        value={customSeasonText}
                        onChange={(e) => setCustomSeasonText(e.target.value)}
                        placeholder="請輸入新賽季分類名稱"
                        className="w-full p-2 mt-1 border-2 border-[#FB8500] rounded-lg bg-white outline-none placeholder:text-gray-400 font-bold"
                      />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-[10px] block">主題：</label>
                    <select 
                      value={isCustomCategory ? "CUSTOM" : newCardCategory}
                      onChange={(e) => {
                        if (e.target.value === "CUSTOM") {
                          setIsCustomCategory(true);
                        } else {
                          setIsCustomCategory(false);
                          setNewCardCategory(e.target.value);
                        }
                      }}
                      className="w-full p-2 border-2 border-[#023047] rounded-lg bg-white"
                    >
                      {CATEGORIES.filter(c => c !== "全部").map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                      <option value="CUSTOM">➕ 新增自定義主題...</option>
                    </select>
                    {isCustomCategory && (
                      <input 
                        type="text"
                        value={customCategoryText}
                        onChange={(e) => setCustomCategoryText(e.target.value)}
                        placeholder="請輸入新主題名稱"
                        className="w-full p-2 mt-1 border-2 border-[#FB8500] rounded-lg bg-white outline-none placeholder:text-gray-400 font-bold"
                      />
                    )}
                  </div>
                  <div>
                    <label className="text-[10px] block">稀有星級 (1-5)：</label>
                    <input 
                      type="number" 
                      min={1} 
                      max={5} 
                      value={newCardRarity}
                      onChange={(e) => setNewCardRarity(Number(e.target.value))}
                      className="w-full p-2 border-2 border-[#023047] rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] block">卡片表情符號 (Icon)：</label>
                    <input 
                      type="text" 
                      value={newCardImageUrl}
                      onChange={(e) => setNewCardImageUrl(e.target.value)}
                      className="w-full p-2 border-2 border-[#023047] rounded-lg bg-white text-center text-lg"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-1.5">
                    <input 
                      type="checkbox" 
                      id="card-gold-check"
                      checked={newCardIsGold}
                      onChange={(e) => setNewCardIsGold(e.target.checked)}
                      className="w-4 h-4 cursor-pointer accent-[#FB8500]"
                    />
                    <label htmlFor="card-gold-check" className="text-[11px] cursor-pointer selection:bg-none">設為『無法贈送之黃金卡牌』(金卡)</label>
                  </div>

                  <button
                    type="submit"
                    disabled={adminLoading}
                    className="py-1.5 px-4 bg-[#FB8500] hover:bg-[#FFB703] text-white hover:text-[#023047] border-2 border-[#023047] rounded-xl text-xs font-black shadow-[2px_2px_0_0_#023047] cursor-pointer"
                  >
                    {adminLoading ? "正在新增..." : "新增卡片"}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Filter Toolbar */}
        <div className="bg-white border-4 border-[#023047] rounded-3xl p-5 shadow-[4px_4px_0_0_#219EBC] space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-2.5 w-4 h-4 text-[#219EBC]" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="搜尋卡牌名稱、主題、星等..."
                className="w-full pl-9 pr-4 py-2 border-2 border-[#023047] rounded-xl text-xs text-[#023047] placeholder-[#023047]/50 focus:outline-none bg-white font-bold"
              />
            </div>
            <div className="flex items-center gap-1.5 border-2 border-[#023047] bg-[#F0F7FF] rounded-xl p-0.5 self-start">
              <button
                onClick={() => setViewMode("grid")}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${viewMode === "grid" ? "bg-[#FFB703] text-[#023047] border border-[#023047] shadow-sm" : "text-[#023047]/50 hover:text-[#023047]"}`}
                title="網格模式"
              >
                <Grid className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewMode("list")}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${viewMode === "list" ? "bg-[#FFB703] text-[#023047] border border-[#023047] shadow-sm" : "text-[#023047]/50 hover:text-[#023047]"}`}
                title="清單模式"
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div>
              <label className="text-[10px] text-[#023047] font-black block mb-1">賽季</label>
              <select
                value={selectedSeason}
                onChange={(e) => setSelectedSeason(e.target.value)}
                className="w-full p-2 border-2 border-[#023047] rounded-lg text-[#023047] bg-white font-bold cursor-pointer"
              >
                {SEASONS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] text-[#023047] font-black block mb-1">主題分類</label>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="w-full p-2 border-2 border-[#023047] rounded-lg text-[#023047] bg-white font-bold cursor-pointer"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] text-[#023047] font-black block mb-1">稀有星等</label>
              <select
                value={selectedRarity === "全部" ? "全部" : selectedRarity}
                onChange={(e) => setSelectedRarity(e.target.value === "全部" ? "全部" : Number(e.target.value))}
                className="w-full p-2 border-2 border-[#023047] rounded-lg text-[#023047] bg-white font-bold cursor-pointer"
              >
                <option value="全部">全部星等</option>
                {[1, 2, 3, 4, 5].map((star) => (
                  <option key={star} value={star}>{star} 顆星 ⭐</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] text-[#023047] font-black block mb-1">持有狀態</label>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as any)}
                className="w-full p-2 border-2 border-[#023047] rounded-lg text-[#023047] bg-white font-bold cursor-pointer"
              >
                <option value="all">顯示全部</option>
                <option value="missing">我缺少的卡 (0張 / Wanted)</option>
                <option value="duplicates">我有多餘的卡 (&gt;1張)</option>
              </select>
            </div>
          </div>
        </div>

        {sortedCards.length === 0 ? (
          <div className="py-16 text-center bg-[#F0F7FF] border-4 border-dashed border-[#023047]/20 rounded-3xl">
            <Sparkles className="w-12 h-12 text-[#219EBC] mx-auto mb-3" />
            <h4 className="text-sm font-black text-[#023047]">沒有找到任何符合的卡牌</h4>
            <p className="text-xs text-[#023047]/60 mt-1 max-w-md mx-auto font-bold">
              嘗試更換篩選條件、賽季、或者重新載入您的關鍵字。
            </p>
          </div>
        ) : viewMode === "grid" ? (
          
          /* Grid mode layout */
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {sortedCards.map((card) => {
              const info = activeInv[card.id] || { quantity: 0, wanted: false };
              const isSelected = selectedCard?.id === card.id;
              
              return (
                <div
                  key={card.id}
                  onClick={() => setSelectedCard(card)}
                  className={`border-4 rounded-3xl p-3.5 text-center cursor-pointer transition-all relative flex flex-col justify-between overflow-hidden shadow-[2px_2px_0_0_#023047] hover:scale-102 hover:-translate-y-0.5 ${
                    isSelected 
                      ? "bg-[#FFE8A3] border-[#023047] ring-4 ring-[#FB8500]/40" 
                      : info.quantity > 0 
                        ? "bg-white border-[#023047] hover:border-[#FB8500]" 
                        : "bg-white/40 border-[#023047]/20 text-[#023047]/40 hover:bg-white hover:border-[#023047]"
                  }`}
                >
                  {/* Wanted sticker */}
                  {info.wanted && (
                    <span className="absolute left-1.5 top-1.5 text-[9px] px-2 py-0.5 rounded-full font-black bg-[#FB8500] text-white border-2 border-[#023047] shadow-sm z-10">
                      缺卡
                    </span>
                  )}
                  {/* Gold sticker */}
                  {card.isGold && (
                    <span className="absolute right-1.5 top-1.5 text-[9px] px-2 py-0.5 rounded-full font-black bg-[#FFB703] text-[#023047] border-2 border-[#023047] shadow-sm z-10">
                      金卡
                    </span>
                  )}
 
                  {/* Icon illustration */}
                  <div className={`w-16 h-16 rounded-full mx-auto my-3 flex items-center justify-center text-4xl border-2 border-[#023047] shadow-inner ${
                    info.quantity > 0 ? "bg-[#8ECAE6]/30" : "bg-gray-100/50 filter grayscale opacity-40"
                  }`}>
                    {card.imageUrl}
                  </div>
 
                  <div>
                    <span className="block text-[10px] text-[#219EBC] font-black truncate mb-0.5">{card.category}</span>
                    <h4 className="text-xs font-black text-[#023047] truncate px-1">{card.name}</h4>
                    <div className="flex justify-center text-[10px] text-[#FB8500] my-1 font-extrabold">
                      {Array.from({ length: card.rarity }).map((_, i) => "★").join("")}
                    </div>
                  </div>
 
                  <div className="border-t-2 border-[#023047]/10 pt-2 mt-1.5 text-[10px]">
                    <span className={`font-black ${info.quantity > 0 ? "text-[#023047]" : "text-[#023047]/30"}`}>
                      持有：{info.quantity} 張
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          
          /* List mode layout */
          <div className="bg-white border-4 border-[#023047] rounded-3xl shadow-[4px_4px_y_0_#023047] overflow-hidden divide-y-2 divide-[#023047]/10">
            {sortedCards.map((card) => {
              const info = activeInv[card.id] || { quantity: 0, wanted: false };
              const isSelected = selectedCard?.id === card.id;
 
              return (
                <div
                  key={card.id}
                  onClick={() => setSelectedCard(card)}
                  className={`p-3.5 flex items-center gap-4 cursor-pointer hover:bg-[#F0F7FF] transition-all ${
                    isSelected ? "bg-[#FFE8A3] border-l-8 border-l-[#FB8500]" : ""
                  }`}
                >
                  <div className="text-2xl w-10 h-10 rounded-xl bg-[#8ECAE6]/40 border-2 border-[#023047] flex items-center justify-center font-black">
                    {card.imageUrl}
                  </div>
                  <div className="flex-1 min-w-0 font-bold text-[#023047]">
                    <div className="flex items-center gap-2">
                      <h4 className="font-black text-xs text-[#023047] truncate">{card.name}</h4>
                      {card.isGold && (
                        <span className="text-[9px] px-1.5 py-0.2 bg-[#FFB703] text-[#023047] border border-[#023047] rounded font-black">金卡</span>
                      )}
                      {info.wanted && (
                        <span className="text-[9px] px-1.5 py-0.2 bg-[#FB8500] text-white border border-[#023047] rounded font-black">缺卡</span>
                      )}
                    </div>
                    <p className="text-[10px] text-[#219EBC] font-black mt-0.5">
                      {card.season} • {card.category} • {card.rarity}星級
                    </p>
                  </div>
                  
                  <div className="flex gap-0.5 text-xs text-[#FB8500] font-black">
                    {Array.from({ length: card.rarity }).map((_, i) => "★").join("")}
                  </div>
 
                  <div className="text-right pl-3 text-xs font-black">
                    <span className={`block ${info.quantity > 0 ? "text-[#023047]" : "text-[#023047]/30"}`}>
                      {info.quantity} 張
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* RIGHT SECTION: CORE DETAIL PANEL & FRIEND COLLABORATION (FR-301) */}
      <div className="lg:col-span-4 lg:sticky lg:top-6 space-y-4">
        {selectedCard ? (
          <div className="bg-white border-4 border-[#023047] rounded-3xl p-5 shadow-[6px_6px_0_0_#FFB703] space-y-4">
            
            {/* Header description */}
            <div className="text-center pb-3 border-b-2 border-[#023047]/10">
              <span className="text-[10px] text-[#219EBC] font-black block mb-1">
                {selectedCard.season} • {selectedCard.category}
              </span>
              <div className="text-5xl my-4 py-2 w-20 h-20 rounded-full bg-[#F0F7FF] border-2 border-[#023047] mx-auto flex items-center justify-center shadow-inner">
                {selectedCard.imageUrl}
              </div>
              <h3 className="font-black text-[#023047] text-base flex justify-center items-center gap-1.5">
                {selectedCard.name}
              </h3>
              <div className="flex justify-center text-[#FB8500] gap-0.5 mt-1 font-bold">
                {Array.from({ length: 5 }).map((_, i) => (
                  <span key={i} className="text-sm">
                    {i < selectedCard.rarity ? "★" : "☆"}
                  </span>
                ))}
              </div>
            </div>

            {/* My Stock Inventory adjustment (FR-201, 202, 206) */}
            <div className="bg-[#F0F7FF] border-2 border-[#023047] rounded-2xl p-3.5 space-y-3 shadow-[2px_2px_0_0_#023047]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-[#023047]">我的持有數量：</span>
                <div className="flex items-center bg-white border-2 border-[#023047] rounded-lg overflow-hidden">
                  <button
                    onClick={() => handleQtyChange(selectedCard.id, -1)}
                    className="p-1 px-2.5 hover:bg-[#FFE8A3] text-[#023047] font-black text-xs cursor-pointer transition-colors"
                    title="減少庫存"
                  >
                    <Minus className="w-3" />
                  </button>
                  <span className="px-3 text-xs font-black text-[#023047] bg-[#F0F7FF]/50 border-x-2 border-[#023047]">
                    {activeInv[selectedCard.id]?.quantity || 0}
                  </span>
                  <button
                    onClick={() => handleQtyChange(selectedCard.id, 1)}
                    className="p-1 px-2.5 hover:bg-[#FFE8A3] text-[#023047] font-black text-xs cursor-pointer transition-colors"
                    title="增加庫存"
                  >
                    <Plus className="w-3" />
                  </button>
                </div>
              </div>

              {/* Set as Wanted (FR-205) */}
              <div className="flex items-center justify-between border-t-2 border-[#023047]/10 pt-2.5">
                <span className="text-xs font-black text-[#023047] flex items-center gap-1">
                  標記為我的「缺少卡牌」：
                </span>
                <input
                  type="checkbox"
                  checked={activeInv[selectedCard.id]?.wanted || false}
                  onChange={() => handleWantedToggle(selectedCard.id)}
                  className="w-4 h-4 text-[#FB8500] border-2 border-[#023047] rounded focus:ring-[#FB8500] accent-[#FB8500] cursor-pointer"
                />
              </div>

              {/* Tradable limitations (FR-304: Gold block) */}
              <div className="pt-2 border-t-2 border-[#023047]/10 flex items-center justify-between text-[10px]">
                <span className="text-[#023047]/60 font-bold">交換狀態限制：</span>
                {selectedCard.isGold ? (
                  <span className="text-[#023047] bg-[#FFE8A3] font-black px-2 py-0.5 rounded-full border border-[#023047] flex items-center gap-0.5 shadow-sm">
                    <ShieldAlert className="w-3 h-3 text-[#FB8500]" />
                    金卡：不可贈送與交換
                  </span>
                ) : (
                  <span className="text-white bg-[#219EBC] font-black px-2 py-0.5 rounded-full border border-[#023047] flex items-center gap-0.5 shadow-sm">
                    <Check className="w-3 h-3 text-white" />
                    一般：支援互贈交換
                  </span>
                )}
              </div>
            </div>

          </div>
        ) : (
          <div className="bg-white border-4 border-[#023047] rounded-3xl p-6 text-center shadow-[4px_4px_0_0_#023047]">
            <Info className="w-8 h-8 text-[#219EBC] mx-auto mb-2" />
            <p className="text-xs text-[#023047] font-bold">請從左側點選卡片查看詳細規格、贈送限制與進行好友同步協作。</p>
          </div>
        )}
      </div>

    </div>
  );
}
