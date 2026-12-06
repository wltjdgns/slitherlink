const firebaseConfig = {
  apiKey: "AIzaSyCxi4KjOT23jBU1365MMFT5HdeI2OOKgZs",
  authDomain: "appletjdgns.firebaseapp.com",
  projectId: "appletjdgns",
  storageBucket: "appletjdgns.firebasestorage.app",
  messagingSenderId: "1091859124353",
  appId: "1:1091859124353:web:db8b3cd581a6c778e53d80",
  databaseURL: "https://appletjdgns-default-rtdb.firebaseio.com"
};

window.FIREBASE_READY = typeof firebase !== 'undefined';
const FB_app = FIREBASE_READY ? firebase.initializeApp(firebaseConfig) : null;
const auth = FB_app && firebase.auth();
const db = FB_app && firebase.firestore();
const rtdb = FB_app && firebase.database();
const provider = FB_app && new firebase.auth.GoogleAuthProvider();
const FB_offline = () => new Error('서버에 연결할 수 없습니다.');

var currentUser = null;
var isGuest = false;
var guestSlitherlinkRecords = {}; // 게스트용 임시 메모리 기록
var guestSlitherlinkHistory = [];

// 인증 상태 감시 (글로벌 상태만 유지)
if (FIREBASE_READY) auth.onAuthStateChanged((user) => {
    if (user && !user.isAnonymous) {
        currentUser = user;
        isGuest = false;
        ensureUserDocument(user);
    } else if (!isGuest) {
        currentUser = null;
    }
});

// 게스트 세션 초기화 (React에서 호출)
window.resetGuestSession = () => {
    guestSlitherlinkRecords = {};
    guestSlitherlinkHistory = [];
    isGuest = false;
    currentUser = null;
};

async function ensureUserDocument(user) {
    const userRef = db.collection('users').doc(user.uid);
    try {
        const userSnap = await userRef.get();
        if (!userSnap.exists) {
            await userRef.set({ gameNickname: null }, { merge: true });
        }
    } catch (e) {
        console.error("Error ensuring user document:", e);
    }
}

// 게임 닉네임 조회
window.fetchUserNickname = async (uid) => {
    if (!FIREBASE_READY) return null;
    try {
        const snap = await db.collection('users').doc(uid).get();
        if (snap.exists) return snap.data().gameNickname || null;
        return null;
    } catch(e) { return null; }
};

// 닉네임 중복 확인 (true = 사용 가능)
window.checkNicknameAvailable = async (nickname, currentUid) => {
    try {
        const snap = await db.collection('users')
            .where('gameNickname', '==', nickname.trim())
            .get();
        // 본인 문서만 있으면 사용 가능
        return snap.empty || snap.docs.every(doc => doc.id === currentUid);
    } catch(e) { return true; } // 오류 시 통과
};

// 게임 닉네임 저장
window.saveGameNickname = async (uid, nickname) => {
    if (!FIREBASE_READY) return false;
    try {
        await db.collection('users').doc(uid).set({ gameNickname: nickname.trim() }, { merge: true });
        return true;
    } catch(e) {
        console.error("Failed to save nickname:", e);
        return false;
    }
};

// 로그인 함수
window.login = async () => {
    if (!FIREBASE_READY) throw FB_offline();
    try {
        isGuest = false;
        await auth.signInWithPopup(provider);
    } catch (error) {
        console.error("Login failed:", error);
        alert("로그인에 실패했습니다. 카카오톡 같은 앱 안 브라우저에서는 구글 로그인이 막혀 있을 수 있습니다. Chrome이나 Safari에서 열어 주세요.");
    }
};

// 로그아웃 함수
window.logout = async () => {
    if (!FIREBASE_READY) return;
    try {
        if (isGuest) {
            isGuest = false;
            currentUser = null;
            if (auth.currentUser) await auth.signOut();
        } else {
            await auth.signOut();
        }
    } catch (error) {
        console.error("Logout failed:", error);
    }
};

// entry: a GameRecords.historyEntry of the solved board, kept with the record in the same write
window.saveSlitherlinkRecord = async (puzzle, time, helped = false, entry = null) => {
    if (!FIREBASE_READY) return false;
    const key = GameRecords.recordKey(puzzle);
    try {
        if (!currentUser) return false;
        if (isGuest) {
            guestSlitherlinkRecords[key] = GameRecords.merge(guestSlitherlinkRecords[key], time, helped);
            if (entry) guestSlitherlinkHistory = GameRecords.addHistory(guestSlitherlinkHistory, entry);
            return true;
        }
        const ref = db.collection('users').doc(currentUser.uid);
        const snap = await ref.get();
        const stored = (snap.exists && snap.data().slitherlinkRecords) || {};
        const moved = GameRecords.migrate(stored);
        const records = moved || stored;
        const merged = GameRecords.merge(records[key], time, helped);
        const history = entry ? { slitherlinkHistory: GameRecords.addHistory(snap.exists && snap.data().slitherlinkHistory, entry) } : {};
        if (!snap.exists) {
            await ref.set({ slitherlinkRecords: { [key]: merged }, ...history }, { merge: true });
            return true;
        }
        // old square keys move to the new keys in the same write; no other field changes
        if (moved) {
            await ref.update({ slitherlinkRecords: { ...moved, [key]: merged }, ...history });
            return true;
        }
        // a field path keeps "hex-2-3" a single key
        await ref.update(new firebase.firestore.FieldPath('slitherlinkRecords', key), merged, ...Object.entries(history).flat());
        return true;
    } catch (e) {
        console.error("Failed to save slitherlink record:", e);
        return false;
    }
};

// { records, history }: per-puzzle totals and the solved boards, newest first
window.fetchSlitherlinkRecords = async () => {
    if (!FIREBASE_READY) return null;
    try {
        if (!currentUser) return { records: {}, history: [] };
        if (isGuest) return { records: { ...guestSlitherlinkRecords }, history: guestSlitherlinkHistory };
        const snap = await db.collection('users').doc(currentUser.uid).get();
        const data = snap.exists ? snap.data() : {};
        const stored = data.slitherlinkRecords || {};
        return { records: GameRecords.migrate(stored) || stored, history: Array.isArray(data.slitherlinkHistory) ? data.slitherlinkHistory : [] };
    } catch (e) {
        console.error("Failed to fetch slitherlink records:", e);
        return null;
    }
};
