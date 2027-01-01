export function getCurrentYearIST(): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      year: 'numeric',
      timeZone: 'Asia/Kolkata',
    }).format(new Date());
  } catch {
    return String(new Date().getFullYear());
  }
}

export function getAcademicYearSpanIST(): string {
  const year = Number(getCurrentYearIST());
  if (!Number.isFinite(year)) return `${new Date().getFullYear()}-${String((new Date().getFullYear() + 1) % 100).padStart(2, '0')}`;
  return `${year}-${String((year + 1) % 100).padStart(2, '0')}`;
}
