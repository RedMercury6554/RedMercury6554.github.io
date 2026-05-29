import { 
  db, 
  auth, 
  googleProvider, 
  OperationType, 
  handleFirestoreError 
} from "./firebase";
import { 
  signInWithPopup, 
  signOut, 
  User as FirebaseUser 
} from "firebase/auth";
import { 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs, 
  updateDoc, 
  addDoc,
  query, 
  where, 
  onSnapshot,
  orderBy,
  limit,
  writeBatch,
  deleteDoc
} from "firebase/firestore";
import { Card, User as UserType, InventoryItem, Exchange, OperationLog, TradeCardItem, FriendRequest, Notification } from "../types";

// Seed definitions
const DEFAULT_CARDS: Card[] = [
  { id: "pt-ocean-01", name: "粉紅海豚", rarity: 5, isGold: false, imageUrl: "🐬", season: "第一季：陽光夏日", category: "海洋家族" },
  { id: "pt-ocean-02", name: "巨型大王烏賊", rarity: 5, isGold: true, imageUrl: "🦑", season: "第一季：陽光夏日", category: "海洋家族" },
  { id: "pt-ocean-03", name: "木偶魚", rarity: 2, isGold: false, imageUrl: "🐠", season: "第一季：陽光夏日", category: "海洋家族" },
  { id: "pt-ocean-04", name: "藍色殺人鯨", rarity: 4, isGold: false, imageUrl: "🐳", season: "第一季：陽光夏日", category: "海洋家族" },
  { id: "pt-ocean-05", name: "尼莫小丑魚", rarity: 1, isGold: false, imageUrl: "🐟", season: "第一季：陽光夏日", category: "海洋家族" },
  { id: "pt-ocean-06", name: "鬼蝠魟", rarity: 3, isGold: false, imageUrl: "🪁", season: "第一季：陽光夏日", category: "海洋家族" },

  { id: "pt-space-01", name: "阿波羅火箭", rarity: 5, isGold: true, imageUrl: "🚀", season: "第二季：太空之旅", category: "太空冒險" },
  { id: "pt-space-02", name: "太空奇幻狗", rarity: 3, isGold: false, imageUrl: "🐕‍🚀", season: "第二季：太空之旅", category: "太空冒險" },
  { id: "pt-space-03", name: "外星小綠人", rarity: 4, isGold: false, imageUrl: "👽", season: "第二季：太空之旅", category: "太空冒險" },
  { id: "pt-space-04", name: "流星雨", rarity: 2, isGold: false, imageUrl: "☄️", season: "第二季：太空之旅", category: "太空冒險" },
  { id: "pt-space-05", name: "哈伯望遠鏡", rarity: 1, isGold: false, imageUrl: "🔭", season: "第二季：太空之旅", category: "太空冒險" },

  { id: "pt-forest-01", name: "狂野金剛", rarity: 5, isGold: false, imageUrl: "🦍", season: "第三季：森林探險", category: "狂野動物" },
  { id: "pt-forest-02", name: "獨角獸精靈", rarity: 5, isGold: true, imageUrl: "🦄", season: "第三季：森林探險", category: "狂野動物" },
  { id: "pt-forest-03", name: "頑皮猴子", rarity: 1, isGold: false, imageUrl: "🐒", season: "第三季：森林探險", category: "狂野動物" },
  { id: "pt-forest-04", name: "微笑樹懶", rarity: 3, isGold: false, imageUrl: "🦥", season: "第三季：森林探險", category: "狂野動物" },
  { id: "pt-forest-05", name: "長頸鹿紳士", rarity: 4, isGold: false, imageUrl: "🦒", season: "第三季：森林探險", category: "狂野動物" }
];

export async function loginWithGoogle(): Promise<FirebaseUser | null> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (err) {
    console.error("Google authentication popup cancelled or failed:", err);
    return null;
  }
}

export async function logoutUser() {
  await signOut(auth);
}

// Check or establish user record in Firestore
export async function syncUserInFirestore(fbUser: FirebaseUser): Promise<UserType> {
  const userRef = doc(db, "users", fbUser.uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as UserType;
    } else {
      // First time sign-in, create profile record
      const isSuperAdmin = fbUser.email === "eggrollpyparty@gmail.com";
      const username = fbUser.email ? fbUser.email.split("@")[0] : `user-${fbUser.uid.substring(0, 6)}`;
      const defaultUser: UserType & { email: string; role: string } = {
        id: fbUser.uid,
        username,
        displayName: fbUser.displayName || `玩家-${username}`,
        googleName: fbUser.displayName || fbUser.email || "Google Account User",
        avatarUrl: fbUser.photoURL || "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=120&auto=format&fit=crop&q=80",
        bio: isSuperAdmin ? "✨ 我是天天玩樂園主管理員，任何卡卡問題來找我！" : "天天玩樂園卡牌互助會，歡迎加我好友進行贈卡或交換！",
        email: fbUser.email || "",
        role: isSuperAdmin ? "admin" : "user", // "admin" | "vice_admin" | "user"
        createdAt: new Date().toISOString()
      };
      await setDoc(userRef, defaultUser);
      return defaultUser as UserType;
    }
  } catch (err) {
    return handleFirestoreError(err, OperationType.WRITE, `users/${fbUser.uid}`);
  }
}

// Assign user permission (Admin only)
export async function assignUserRole(targetUserId: string, role: "admin" | "vice_admin" | "user"): Promise<void> {
  const userRef = doc(db, "users", targetUserId);
  try {
    await updateDoc(userRef, { role });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUserId}`);
  }
}

// Get all system cards (or seed them automatically if collection is empty)
export async function ensureAndFetchCards(): Promise<Card[]> {
  const cardsCol = collection(db, "cards");
  try {
    const snap = await getDocs(cardsCol);
    if (snap.empty) {
      // Seeding in Batch
      const batch = writeBatch(db);
      for (const card of DEFAULT_CARDS) {
        const cardRef = doc(db, "cards", card.id);
        batch.set(cardRef, card);
      }
      await batch.commit();
      return DEFAULT_CARDS;
    } else {
      const cards: Card[] = [];
      snap.forEach((doc) => {
        cards.push(doc.data() as Card);
      });
      return cards;
    }
  } catch (err) {
    return handleFirestoreError(err, OperationType.GET, "cards");
  }
}

// Real-time cards dictionary listener
export function listenToCards(onUpdate: (cards: Card[]) => void) {
  return onSnapshot(collection(db, "cards"), (snap) => {
    const list: Card[] = [];
    snap.forEach((d) => {
      list.push(d.data() as Card);
    });
    // Fallback if empty
    if (list.length === 0) {
      ensureAndFetchCards().then(onUpdate);
    } else {
      onUpdate(list);
    }
  }, (err) => {
    handleFirestoreError(err, OperationType.LIST, "cards");
  });
}

// Real-time users catalogs listener
export function listenToUsers(onUpdate: (users: UserType[]) => void) {
  return onSnapshot(collection(db, "users"), (snap) => {
    const list: UserType[] = [];
    snap.forEach((d) => {
      list.push(d.data() as UserType);
    });
    onUpdate(list);
  }, (err) => {
    handleFirestoreError(err, OperationType.LIST, "users");
  });
}

// Real-time single user inventory listener
export function listenToUserInventory(userId: string, onUpdate: (inventory: { [cardId: string]: InventoryItem }) => void) {
  const colRef = collection(db, "users", userId, "inventory");
  return onSnapshot(colRef, (snap) => {
    const inv: { [cardId: string]: InventoryItem } = {};
    snap.forEach((d) => {
      const item = d.data() as InventoryItem;
      inv[item.cardId] = item;
    });
    onUpdate(inv);
  }, (err) => {
    handleFirestoreError(err, OperationType.LIST, `users/${userId}/inventory`);
  });
}

// Write or update inventory holding
export async function updateInventory(userId: string, cardId: string, quantity: number, wanted: boolean): Promise<void> {
  const docRef = doc(db, "users", userId, "inventory", cardId);
  try {
    await setDoc(docRef, { cardId, quantity: Math.max(0, quantity), wanted });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userId}/inventory/${cardId}`);
  }
}

// Real-time friends lists registry
export function listenToFriends(userId: string, onUpdate: (friends: string[]) => void) {
  const colRef = collection(db, "users", userId, "friends");
  return onSnapshot(colRef, (snap) => {
    const list: string[] = [];
    snap.forEach((d) => {
      const data = d.data();
      if (data.active) {
        list.push(d.id);
      }
    });
    onUpdate(list);
  }, (err) => {
    handleFirestoreError(err, OperationType.LIST, `users/${userId}/friends`);
  });
}

// Mutually link friends
export async function addFriendRelation(userId: string, userDisplayName: string, userAvatar: string, friendId: string, friendDisplayName: string, friendAvatar: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    const selfFriendRef = doc(db, "users", userId, "friends", friendId);
    const peerFriendRef = doc(db, "users", friendId, "friends", userId);

    batch.set(selfFriendRef, { friendId, displayName: friendDisplayName, avatarUrl: friendAvatar, active: true });
    batch.set(peerFriendRef, { friendId: userId, displayName: userDisplayName, avatarUrl: userAvatar, active: true });
    
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userId}/friends/${friendId}`);
  }
}

// Mutually dissociate friends
export async function removeFriendRelation(userId: string, friendId: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    const selfFriendRef = doc(db, "users", userId, "friends", friendId);
    const peerFriendRef = doc(db, "users", friendId, "friends", userId);

    batch.delete(selfFriendRef);
    batch.delete(peerFriendRef);

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userId}/friends/${friendId}`);
  }
}

// Create Card
export async function createCard(cardName: string, rarity: number, isGold: boolean, imageUrl: string, season: string, category: string): Promise<Card> {
  const id = `pt-custom-${Date.now()}`;
  const card: Card = { id, name: cardName, rarity, isGold, imageUrl: imageUrl || "🎁", season, category };
  try {
    await setDoc(doc(db, "cards", id), card);
    return card;
  } catch (err) {
    return handleFirestoreError(err, OperationType.CREATE, `cards/${id}`);
  }
}

// Real-time system trades listener
export function listenToTrades(userId: string, onUpdate: (exchanges: Exchange[]) => void) {
  // To avoid complex index setups initially, we listen to all exchanges and filter client side
  return onSnapshot(collection(db, "exchanges"), (snap) => {
    const trades: Exchange[] = [];
    snap.forEach((d) => {
      const ex = d.data() as Exchange;
      if (ex.senderId === userId || ex.receiverId === userId) {
        trades.push(ex);
      }
    });
    // Sort descending by timestamp
    trades.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    onUpdate(trades);
  }, (err) => {
    handleFirestoreError(err, OperationType.LIST, "exchanges");
  });
}

// Create new Exchange Proposal
export async function createTradeExchange(
  senderId: string, 
  senderName: string, 
  receiverId: string, 
  receiverName: string, 
  offeredCards: TradeCardItem[], 
  requestedCards: TradeCardItem[]
): Promise<Exchange> {
  const id = `swap-${Date.now()}`;
  const exchange: Exchange = {
    id,
    senderId,
    senderName,
    receiverId,
    receiverName,
    offeredCards,
    requestedCards,
    status: "pending",
    timestamp: new Date().toISOString()
  };
  try {
    await setDoc(doc(db, "exchanges", id), exchange);
    return exchange;
  } catch (err) {
    return handleFirestoreError(err, OperationType.CREATE, `exchanges/${id}`);
  }
}

// Execute accept or cancel of trades atomically (FR-303 bilateral balance updates)
export async function processTradeAction(exchangeId: string, action: "accept" | "cancel", activeUserId: string): Promise<void> {
  const tradeRef = doc(db, "exchanges", exchangeId);
  try {
    const snap = await getDoc(tradeRef);
    if (!snap.exists()) {
      throw new Error("此交換提案紀錄已不存在！");
    }
    const ex = snap.data() as Exchange;
    if (ex.status !== "pending") {
      throw new Error("此交易已被處理，不可重複操作！");
    }

    if (action === "cancel") {
      await updateDoc(tradeRef, { status: "cancelled" });
      return;
    }

    // Process ACCEPT: Atomic balance swaps
    const batch = writeBatch(db);

    // 1. Offered cards: Sender deducts, Receiver credits
    for (const item of ex.offeredCards) {
      const senderCardRef = doc(db, "users", ex.senderId, "inventory", item.cardId);
      const receiverCardRef = doc(db, "users", ex.receiverId, "inventory", item.cardId);

      // We read current stock or we decrement. To keep logic robust under Firestore Rules and clients:
      const senderDoc = await getDoc(senderCardRef);
      const currentSenderQty = senderDoc.exists() ? (senderDoc.data() as InventoryItem).quantity : 0;
      if (currentSenderQty < item.quantity) {
        throw new Error(`交換中止：發起人 [${ex.senderName}] 擁有的「${item.name}」庫存不足 (${currentSenderQty} 張)`);
      }

      const receiverDoc = await getDoc(receiverCardRef);
      const currentReceiverQty = receiverDoc.exists() ? (receiverDoc.data() as InventoryItem).quantity : 0;

      batch.set(senderCardRef, { 
        cardId: item.cardId, 
        quantity: Math.max(0, currentSenderQty - item.quantity), 
        wanted: false 
      });
      batch.set(receiverCardRef, { 
        cardId: item.cardId, 
        quantity: currentReceiverQty + item.quantity, 
        wanted: false 
      });
    }

    // 2. Requested cards: Receiver deducts, Sender credits
    for (const item of ex.requestedCards) {
      const senderCardRef = doc(db, "users", ex.senderId, "inventory", item.cardId);
      const receiverCardRef = doc(db, "users", ex.receiverId, "inventory", item.cardId);

      const receiverDoc = await getDoc(receiverCardRef);
      const currentReceiverQty = receiverDoc.exists() ? (receiverDoc.data() as InventoryItem).quantity : 0;
      if (currentReceiverQty < item.quantity) {
        throw new Error(`交換中止：您擁有的物資「${item.name}」庫存不足 (${currentReceiverQty} 張)`);
      }

      const senderDoc = await getDoc(senderCardRef);
      const currentSenderQty = senderDoc.exists() ? (senderDoc.data() as InventoryItem).quantity : 0;

      batch.set(receiverCardRef, { 
        cardId: item.cardId, 
        quantity: Math.max(0, currentReceiverQty - item.quantity), 
        wanted: false 
      });
      batch.set(senderCardRef, { 
        cardId: item.cardId, 
        quantity: currentSenderQty + item.quantity, 
        wanted: false 
      });
    }

    // 3. Mark exchange completed
    batch.update(tradeRef, { status: "completed" });
    await batch.commit();

    // 4. Send Notifications (Critical Requirement #4)
    try {
      await sendNotification(
        ex.senderId,
        "交易成功完成 🤝",
        `好消息！您發起與「${ex.receiverName}」的卡牌交換提案已順利落實！對調庫存已同步更正。`,
        "trade"
      );
      await sendNotification(
        ex.receiverId,
        "交易成功完成 🤝",
        `好消息！您同意與「${ex.senderName}」的卡牌交換提案已順利落實！對調庫存已同步更正。`,
        "trade"
      );
    } catch (notifErr) {
      console.error("Failed to send exchange success notifications:", notifErr);
    }

  } catch (err: any) {
    throw new Error(err.message || "處理交易資料同步異常。");
  }
}

// Real-time system logs database listener
export function listenToLogs(onUpdate: (logs: OperationLog[]) => void) {
  const colRef = collection(db, "logs");
  // Sort descending by order default manually or limit
  return onSnapshot(colRef, (snap) => {
    const list: OperationLog[] = [];
    snap.forEach((d) => {
      list.push(d.data() as OperationLog);
    });
    list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    onUpdate(list.slice(0, 50));
  }, (err) => {
    handleFirestoreError(err, OperationType.LIST, "logs");
  });
}

// Write record to central audit log tracker
export async function writeAuditLog(
  operatorId: string,
  operatorName: string,
  targetUserId: string,
  targetUserName: string,
  cardId: string | null,
  cardName: string | null,
  actionType: "add" | "reduce" | "wanted_on" | "wanted_off" | "exchange" | "friend_add" | "friend_remove",
  quantityChange: number
): Promise<void> {
  const id = `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
  const itemLog: OperationLog = {
    id,
    operatorId,
    operatorName,
    targetUserId,
    targetUserName,
    cardId,
    cardName,
    actionType,
    quantityChange,
    createdAt: new Date().toISOString()
  };
  try {
    await setDoc(doc(db, "logs", id), itemLog);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `logs/${id}`);
  }
}

// Admin profiles setup profile
export async function updateProfileDetails(userId: string, displayName: string, bio: string, avatarUrl: string): Promise<void> {
  const docRef = doc(db, "users", userId);
  try {
    await updateDoc(docRef, { displayName, bio, avatarUrl });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`);
  }
}

// Complete database reset to demonstration values (Administrator only)
export async function resetFirestoreDemoDatabase() {
  const batchUsers = [
    {
      id: "sim-kade",
      username: "sim-kade",
      displayName: "資深卡商（Kade）",
      googleName: "Kade Simulated Account",
      avatarUrl: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80",
      bio: "天天玩樂園首席收集大師！第一季卡冊已全滿，熱烈尋求第二季與第三季流星雨、狂野金剛。",
      email: "sim.kade@example.com",
      role: "vice_admin", // Pre-assigned vice admin
      createdAt: new Date().toISOString()
    },
    {
      id: "sim-gamer",
      username: "sim-gamer",
      displayName: "精明卡友 123",
      googleName: "模擬好友 Gamer 123",
      avatarUrl: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=120&auto=format&fit=crop&q=80",
      bio: "佛系玩家，多多指教。目前還缺不少第一季卡，多的重卡可以跟我換任何我有多出來的唷。",
      email: "sim.gamer@example.com",
      role: "user",
      createdAt: new Date().toISOString()
    }
  ];

  try {
    // 1. Reset cards
    for (const card of DEFAULT_CARDS) {
      await setDoc(doc(db, "cards", card.id), card);
    }

    // 2. Clear & Reset simulated users
    for (const dUser of batchUsers) {
      await setDoc(doc(db, "users", dUser.id), dUser);
      
      // Stock seeding for sim-kade
      if (dUser.id === "sim-kade") {
        await setDoc(doc(db, "users", "sim-kade", "inventory", "pt-ocean-01"), { cardId: "pt-ocean-01", quantity: 2, wanted: false });
        await setDoc(doc(db, "users", "sim-kade", "inventory", "pt-ocean-03"), { cardId: "pt-ocean-03", quantity: 0, wanted: true });
        await setDoc(doc(db, "users", "sim-kade", "inventory", "pt-ocean-05"), { cardId: "pt-ocean-05", quantity: 3, wanted: false });
        await setDoc(doc(db, "users", "sim-kade", "inventory", "pt-space-02"), { cardId: "pt-space-02", quantity: 1, wanted: false });
        await setDoc(doc(db, "users", "sim-kade", "inventory", "pt-space-04"), { cardId: "pt-space-04", quantity: 0, wanted: true });
        await setDoc(doc(db, "users", "sim-kade", "inventory", "pt-forest-01"), { cardId: "pt-forest-01", quantity: 0, wanted: true });
        await setDoc(doc(db, "users", "sim-kade", "inventory", "pt-forest-02"), { cardId: "pt-forest-02", quantity: 1, wanted: false });
      }

      // Stock seeding for sim-gamer
      if (dUser.id === "sim-gamer") {
        await setDoc(doc(db, "users", "sim-gamer", "inventory", "pt-ocean-01"), { cardId: "pt-ocean-01", quantity: 0, wanted: true });
        await setDoc(doc(db, "users", "sim-gamer", "inventory", "pt-ocean-03"), { cardId: "pt-ocean-03", quantity: 4, wanted: false });
        await setDoc(doc(db, "users", "sim-gamer", "inventory", "pt-space-02"), { cardId: "pt-space-02", quantity: 0, wanted: true });
        await setDoc(doc(db, "users", "sim-gamer", "inventory", "pt-space-04"), { cardId: "pt-space-04", quantity: 3, wanted: false });
        await setDoc(doc(db, "users", "sim-gamer", "inventory", "pt-forest-01"), { cardId: "pt-forest-01", quantity: 2, wanted: false });
        await setDoc(doc(db, "users", "sim-gamer", "inventory", "pt-forest-02"), { cardId: "pt-forest-02", quantity: 0, wanted: true });
      }
    }

    // 3. Clear exchanges to reboot clean
    const exSnaps = await getDocs(collection(db, "exchanges"));
    for (const doc of exSnaps.docs) {
      await deleteDoc(doc.ref);
    }

    // 4. Clear logs
    const logSnaps = await getDocs(collection(db, "logs"));
    for (const doc of logSnaps.docs) {
      await deleteDoc(doc.ref);
    }

    // Add initial log
    await writeAuditLog("system", "系統管理員", "all", "全體玩家", null, "初始化範例資料庫", "exchange", 0);

  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, "reset_simulation");
  }
}

// ----------------------------------------------------
// FRIEND REQUESTS SERVICE HELPERS
// ----------------------------------------------------

export async function sendFriendRequest(
  senderId: string,
  senderName: string,
  senderAvatar: string,
  receiverId: string,
  receiverName: string,
  receiverAvatar: string
): Promise<void> {
  // Check if a pending or accepted request already exists
  const reqQuery1 = query(
    collection(db, "friendRequests"),
    where("senderId", "==", senderId),
    where("receiverId", "==", receiverId)
  );
  const snap1 = await getDocs(reqQuery1);
  let duplicate = false;
  snap1.forEach(d => {
    const data = d.data();
    if (data.status === "pending" || data.status === "accepted") {
      duplicate = true;
    }
  });

  const reqQuery2 = query(
    collection(db, "friendRequests"),
    where("senderId", "==", receiverId),
    where("receiverId", "==", senderId)
  );
  const snap2 = await getDocs(reqQuery2);
  snap2.forEach(d => {
    const data = d.data();
    if (data.status === "pending" || data.status === "accepted") {
      duplicate = true;
    }
  });

  if (duplicate) {
    throw new Error("您與對方已存在好友申請，正在等待審查或雙方已是好友！");
  }

  // Generate ID
  const id = `req-${Date.now()}`;
  const docRef = doc(db, "friendRequests", id);
  const payload: FriendRequest = {
    id,
    senderId,
    senderName,
    senderAvatar,
    receiverId,
    receiverName,
    receiverAvatar,
    status: "pending",
    timestamp: new Date().toISOString()
  };
  await setDoc(docRef, payload);
  
  // Also send a notification to the receiver
  await sendNotification(
    receiverId,
    "收到好友申請 📬",
    `玩家「${senderName}」向您發送了好友申請！可前往「天天好友聯絡簿」進行審理。`,
    "friend_request"
  );
}

export function listenToFriendRequests(userId: string, onUpdate: (requests: FriendRequest[]) => void) {
  return onSnapshot(collection(db, "friendRequests"), (snap) => {
    const list: FriendRequest[] = [];
    snap.forEach((d) => {
      const data = d.data() as FriendRequest;
      if (data.senderId === userId || data.receiverId === userId) {
        list.push(data);
      }
    });
    list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    onUpdate(list);
  }, (err) => {
    console.error("Error listening to friendRequests", err);
  });
}

export async function acceptFriendRequest(request: FriendRequest): Promise<void> {
  try {
    const batch = writeBatch(db);
    const reqRef = doc(db, "friendRequests", request.id);
    batch.update(reqRef, { status: "accepted" });
    await batch.commit();

    // Now establish the actual reciprocal friend relationship
    await addFriendRelation(
      request.senderId,
      request.senderName,
      request.senderAvatar,
      request.receiverId,
      request.receiverName,
      request.receiverAvatar
    );

    // Notify original sender
    await sendNotification(
      request.senderId,
      "好友申請已通過 🎉",
      `「${request.receiverName}」已接受您的好友申請！歡迎即時查看對方收藏並相互送卡或交換拉。`,
      "friend_request"
    );

    // Write audit log
    await writeAuditLog(
      request.receiverId,
      request.receiverName,
      request.senderId,
      request.senderName,
      null,
      null,
      "friend_add",
      0
    );
  } catch (err: any) {
    throw new Error(err.message || "接受好友申請失敗");
  }
}

export async function declineFriendRequest(requestId: string, receiverId: string, receiverName: string, senderId: string): Promise<void> {
  const reqRef = doc(db, "friendRequests", requestId);
  await updateDoc(reqRef, { status: "declined" });

  // Notify original sender
  await sendNotification(
    senderId,
    "好友申請未通過 🚫",
    `玩家「${receiverName}」婉拒了您的好友申請。`,
    "friend_request"
  );
}

// ----------------------------------------------------
// NOTIFICATIONS SERVICE HELPERS
// ----------------------------------------------------

export async function sendNotification(
  userId: string,
  title: string,
  message: string,
  type: "gift" | "trade" | "friend_request" | "system"
): Promise<void> {
  const id = `ntf-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
  const docRef = doc(db, "notifications", id);
  const payload: Notification = {
    id,
    userId,
    title,
    message,
    read: false,
    timestamp: new Date().toISOString(),
    type
  };
  await setDoc(docRef, payload);
}

export function listenToNotifications(userId: string, onUpdate: (notifications: Notification[]) => void) {
  const colRef = collection(db, "notifications");
  return onSnapshot(colRef, (snap) => {
    const list: Notification[] = [];
    snap.forEach((d) => {
      const data = d.data() as Notification;
      if (data.userId === userId) {
        list.push(data);
      }
    });
    list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    onUpdate(list);
  }, (err) => {
    console.error("Error listening to notifications", err);
  });
}

export async function markNotificationAsRead(id: string): Promise<void> {
  const docRef = doc(db, "notifications", id);
  await updateDoc(docRef, { read: true });
}

export async function markAllNotificationsAsRead(userId: string, notifications: Notification[]): Promise<void> {
  const batch = writeBatch(db);
  for (const n of notifications) {
    if (!n.read && n.userId === userId) {
      const docRef = doc(db, "notifications", n.id);
      batch.update(docRef, { read: true });
    }
  }
  await batch.commit();
}

// ----------------------------------------------------
// GIFT CARDS SERVICE HELPER
// ----------------------------------------------------

export async function giftCardToFriend(
  senderId: string,
  senderName: string,
  receiverId: string,
  receiverName: string,
  cardId: string,
  cardName: string,
  cardImg: string
): Promise<void> {
  const senderCardRef = doc(db, "users", senderId, "inventory", cardId);
  const receiverCardRef = doc(db, "users", receiverId, "inventory", cardId);

  const senderDoc = await getDoc(senderCardRef);
  const currentSenderQty = senderDoc.exists() ? (senderDoc.data() as InventoryItem).quantity : 0;
  
  if (currentSenderQty < 1) {
    throw new Error(`贈卡失敗：您擁有的「${cardName}」庫存不足，無法贈送！`);
  }

  const receiverDoc = await getDoc(receiverCardRef);
  const currentReceiverQty = receiverDoc.exists() ? (receiverDoc.data() as InventoryItem).quantity : 0;

  const batch = writeBatch(db);
  batch.set(senderCardRef, {
    cardId,
    quantity: Math.max(0, currentSenderQty - 1),
    wanted: false
  });
  batch.set(receiverCardRef, {
    cardId,
    quantity: currentReceiverQty + 1,
    wanted: false
  });

  await batch.commit();

  // Send Notification to Receiver (Critical Requirement #4)
  await sendNotification(
    receiverId,
    "收到贈送卡牌 🎁",
    `好消息！「${senderName}」向您贈送了一張卡牌「${cardImg} ${cardName}」！已自動加入您的卡盤收藏中。`,
    "gift"
  );

  // Write audit log
  await writeAuditLog(
    senderId,
    senderName,
    receiverId,
    receiverName,
    cardId,
    cardName,
    "reduce",
    1
  );
}
