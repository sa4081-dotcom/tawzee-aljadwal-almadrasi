// غلاف آمن للتخزين المحلي (localStorage) مع بديل تلقائي في الذاكرة (In-Memory)
// يمنع تعليق التطبيق أو ظهور شاشة بيضاء في متصفح سفاري والوضع الخفي أو عند حظر التخزين

const memoryFallback = new Map<string, string>();
let persistentStorageAvailable: boolean | null = null;
const modeListeners = new Set<() => void>();

function notifyListeners(): void {
  modeListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // تجاهل أي خطأ في المستمع
    }
  });
}

function getNativeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    const storage = window.localStorage;
    if (!storage) return null;
    return storage;
  } catch {
    return null;
  }
}

export function detectStorageAvailability(): boolean {
  if (persistentStorageAvailable !== null) {
    return persistentStorageAvailable;
  }
  try {
    const storage = getNativeStorage();
    if (!storage) {
      persistentStorageAvailable = false;
      return false;
    }
    const probeKey = '__school_timetable_storage_probe__';
    storage.setItem(probeKey, '1');
    const readBack = storage.getItem(probeKey);
    storage.removeItem(probeKey);
    persistentStorageAvailable = readBack === '1';
    return persistentStorageAvailable;
  } catch {
    persistentStorageAvailable = false;
    return false;
  }
}

export function isUsingInMemoryFallback(): boolean {
  return !detectStorageAvailability();
}

export function subscribeStorageModeChange(listener: () => void): () => void {
  modeListeners.add(listener);
  return () => {
    modeListeners.delete(listener);
  };
}

function switchToInMemoryFallback(): void {
  if (persistentStorageAvailable !== false) {
    persistentStorageAvailable = false;
    // محاولة نسخ القيم المقروءة إن أمكن قبل التحول للذاكرة المؤقتة
    try {
      const storage = getNativeStorage();
      if (storage) {
        for (let i = 0; i < storage.length; i++) {
          const k = storage.key(i);
          if (k && !memoryFallback.has(k)) {
            const v = storage.getItem(k);
            if (v !== null) memoryFallback.set(k, v);
          }
        }
      }
    } catch {
      // تجاهل عند حظر القراءة أيضاً
    }
    notifyListeners();
  }
}

export function safeGetItem(key: string): string | null {
  if (!detectStorageAvailability()) {
    return memoryFallback.get(key) ?? null;
  }
  try {
    const storage = getNativeStorage();
    if (!storage) {
      switchToInMemoryFallback();
      return memoryFallback.get(key) ?? null;
    }
    const value = storage.getItem(key);
    if (value !== null) {
      memoryFallback.set(key, value);
    }
    return value;
  } catch {
    switchToInMemoryFallback();
    return memoryFallback.get(key) ?? null;
  }
}

export function safeSetItem(key: string, value: string): void {
  memoryFallback.set(key, value);
  if (!detectStorageAvailability()) {
    return;
  }
  try {
    const storage = getNativeStorage();
    if (!storage) {
      switchToInMemoryFallback();
      return;
    }
    storage.setItem(key, value);
  } catch {
    switchToInMemoryFallback();
  }
}

export function safeRemoveItem(key: string): void {
  memoryFallback.delete(key);
  if (!detectStorageAvailability()) {
    return;
  }
  try {
    const storage = getNativeStorage();
    if (!storage) {
      switchToInMemoryFallback();
      return;
    }
    storage.removeItem(key);
  } catch {
    switchToInMemoryFallback();
  }
}

