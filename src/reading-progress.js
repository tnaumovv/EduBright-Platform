const pageKey = (userId, bookId) => `edubright.reading.${userId}.${bookId}`;
export const recentBookKey = userId => `edubright.lastBook.${userId}`;

export function savedPage(userId, bookId) {
  try {
    const page = Number(localStorage.getItem(pageKey(userId, bookId)));
    return Number.isSafeInteger(page) && page >= 0 ? page : 0;
  } catch { return 0; }
}

export function rememberBook(userId, book, page) {
  try {
    localStorage.setItem(pageKey(userId, book.id), String(page));
    localStorage.setItem(recentBookKey(userId), JSON.stringify({ id: book.id, title: book.title }));
  } catch { /* Reading remains available without local storage. */ }
}

export function recentBook(userId) {
  try {
    const book = JSON.parse(localStorage.getItem(recentBookKey(userId)));
    if (Number.isSafeInteger(book?.id) && book.id > 0 && typeof book.title === 'string')
      return { ...book, page: savedPage(userId, book.id) };
  } catch { /* Older bookmarks only stored a page number. */ }
  return null;
}

export function olderBookIds(userId) {
  try {
    const prefix = `edubright.reading.${userId}.`;
    return Object.keys(localStorage).filter(key => key.startsWith(prefix)).map(key => Number(key.slice(prefix.length)));
  } catch { return []; }
}
