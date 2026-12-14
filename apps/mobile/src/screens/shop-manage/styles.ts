/*
  Shared by ShopManageScreen and the two workspaces split out of it. They were consts at the
  top of that file until it was split; a child needing `inputStyle` is what put them here
  rather than each file keeping its own copy to drift.
*/
export const blue = '#0077B6';
export const inputStyle = { borderWidth: 1, borderColor: '#CDE3EA', borderRadius: 12, backgroundColor: '#F7FBFC', padding: 11, fontSize: 15, color: '#123B64' } as const;
export const button = { backgroundColor: blue, borderRadius: 16, paddingVertical: 13, alignItems: 'center' as const, marginTop: 12 };
