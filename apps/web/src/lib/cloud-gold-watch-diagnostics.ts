/** Explains why a 5-minute independent Gold spot level watch has not fired.
 * Never infers intrabar touches or HFM XAUUSDc broker execution.
 */
export type Sample={price_usd_oz:string|number;observed_at:string};
export type WatchedLevel={
  direction:"ABOVE"|"BELOW";target_price:string|number;
  created_at:string;status:"ACTIVE"|"TRIGGERED"|"CANCELLED";
};
export type WatchDiagnostic={
  state:"TRIGGERED"|"WAIT_NEW_SAMPLE"|"WAIT_SOURCE"|
    "ALREADY_BEYOND"|"ARMED"|"CROSS_PENDING";
  explanation:string;
};
const stamp=(value:string)=>Date.parse(value);
const isPositive=(n:number)=>Number.isFinite(n)&&n>=100&&n<=100000;
export function assessGoldWatch(
  watch:WatchedLevel,
  newest:Sample|null,
  previous:Sample|null,
  now:Date=new Date(),
):WatchDiagnostic{
  if(watch.status==="TRIGGERED")
    return {state:"TRIGGERED",
      explanation:"Persilangan terdeteksi. Pengiriman Telegram diproses oleh jadwal cloud terpisah."};
  const target=Number(watch.target_price),created=stamp(watch.created_at);
  const curr=newest?Number(newest.price_usd_oz):NaN;
  const prev=previous?Number(previous.price_usd_oz):NaN;
  const t=newest?stamp(newest.observed_at):NaN;
  const p=previous?stamp(previous.observed_at):NaN;
  if(!newest||!previous||!isPositive(target)||!isPositive(curr)||
    !isPositive(prev)||!Number.isFinite(created)||!Number.isFinite(t)||
    !Number.isFinite(p)||!Number.isFinite(now.getTime())||p>=t||
    t>now.getTime()+30_000||now.getTime()-t>10*60_000||
    now.getTime()-p>22*60_000||t-p>12*60_000)
    return {state:"WAIT_SOURCE",
      explanation:"Dua sampel spot segar berurutan belum tersedia. Sentuhan harga di antara sampel tidak dapat dibuktikan."};
  if(t<created)
    return {state:"WAIT_NEW_SAMPLE",
      explanation:"Level dibuat setelah sampel terakhir. Tunggu sampel harga berikutnya; perubahan sebelum level dibuat tidak dihitung."};
  const crossed=watch.direction==="ABOVE"?
    prev<target&&curr>=target:prev>target&&curr<=target;
  if(crossed)
    return {state:"CROSS_PENDING",
      explanation:"Dua sampel menunjukkan persilangan. Menunggu proses pemeriksaan level dan pengiriman Telegram."};
  const beyond=watch.direction==="ABOVE"?curr>=target:curr<=target;
  if(beyond)
    return {state:"ALREADY_BEYOND",explanation:watch.direction==="ABOVE"?
      "Sampel terakhir sudah DI ATAS level. Alarm naik hanya aktif jika sampel turun di bawahnya, lalu naik melewatinya kembali.":
      "Sampel terakhir sudah DI BAWAH level. Alarm turun hanya aktif jika sampel naik di atasnya, lalu turun melewatinya kembali."};
  return {state:"ARMED",explanation:watch.direction==="ABOVE"?
    "Sampel terakhir masih di bawah level. Menunggu sampel berikutnya naik melewati batas.":
    "Sampel terakhir masih di atas level. Menunggu sampel berikutnya turun melewati batas."};
}
