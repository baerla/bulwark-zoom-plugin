/** Short fallback invitation, used when Zoom's invitation endpoint is unavailable. */
export function fallbackInvitation({ joinUrl, meetingId, passcode }) {
  const id = String(meetingId).replace(/(\d{3})(\d{4})(\d+)/, '$1 $2 $3');
  const lines = ['Zoom meeting', '', `Join: ${joinUrl}`, `Meeting ID: ${id}`];
  if (passcode) lines.push(`Passcode: ${passcode}`);
  return lines.join('\n');
}
