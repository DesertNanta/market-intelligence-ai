"use client";

import {useEffect,useState,type FormEvent} from "react";
import {BellRing,RefreshCw,ShieldCheck} from "lucide-react";

type Subscription={chatId:string;enabled:boolean;momentumEnabled?:boolean;updatedAt:string};
type ResponseData={
  ok:boolean;subscription?:Subscription|null;deliveryState?:"NOT_VERIFIED";
  code?:string;tradeReady?:false;automaticOrders?:false;
};

export function TelegramAlertSettingsPanel(){
  const [chatId,setChatId]=useState("");
  const [enabled,setEnabled]=useState(false);
  const [momentumEnabled,setMomentumEnabled]=useState(false);
  const [busy,setBusy]=useState(false);
  const [loaded,setLoaded]=useState(false);
  const [saved,setSaved]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    void (async()=>{
      try{
        const res=await fetch("/api/cloud/notifications/telegram",{
          credentials:"same-origin",cache:"no-store",signal:controller.signal});
        const payload=await res.json() as ResponseData;
        if(!res.ok||!payload.ok||payload.deliveryState!=="NOT_VERIFIED"||
          payload.tradeReady!==false||payload.automaticOrders!==false)
          throw Error("Pengaturan belum tersedia.");
        setChatId(payload.subscription?.chatId??"");
        setEnabled(Boolean(payload.subscription?.enabled));
        setMomentumEnabled(Boolean(payload.subscription?.momentumEnabled));
        setSaved(Boolean(payload.subscription));
      }catch{
        if(!controller.signal.aborted)setError("Tidak dapat membaca preferensi Telegram.");
      }finally{
        if(!controller.signal.aborted)setLoaded(true);
      }
    })();
    return ()=>controller.abort();
  },[]);
  const save=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();
    if(busy)return;
    if(!/^[1-9][0-9]{0,14}$/.test(chatId)){
      setError("Chat ID pribadi harus berupa angka positif, maksimum 15 digit.");
      return;
    }
    setBusy(true);setError("");setSaved(false);
    try{
      const res=await fetch("/api/cloud/notifications/telegram",{
        method:"POST",cache:"no-store",credentials:"same-origin",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({chatId,enabled,momentumEnabled}),
      });
      const payload=await res.json() as ResponseData;
      if(!res.ok||!payload.ok||payload.deliveryState!=="NOT_VERIFIED")
        throw Error("Pengaturan tidak berhasil disimpan.");
      setSaved(true);
    }catch{
      setError("Gagal menyimpan preferensi. Periksa koneksi dan coba kembali.");
    }finally{setBusy(false);}
  };
  return <section className="rounded-2xl border border-[#34433d] bg-[#1b2424] p-5"
    aria-label="Notifikasi Telegram level harga Gold">
    <div className="flex flex-wrap items-center gap-2">
      <BellRing size={18} className="text-[#b8d5c4]"/>
      <h2 className="text-base font-semibold text-[#e8efe9]">
        Notifikasi Telegram · Cloud Gold
      </h2>
    </div>
    <p className="mt-2 text-xs leading-5 text-[#b9c8bc]">
      Level harga yang Anda buat di panel Gold dapat memicu pesan Telegram
      walaupun HP, laptop, dan browser tidak sedang membuka aplikasi.
      Hanya snapshot spot Gold API, bukan candle atau rekomendasi broker HFM.
    </p>
    <form onSubmit={e=>void save(e)} className="mt-4 space-y-3">
      <label className="block text-xs text-[#cfdbd2]">
        Telegram Chat ID pribadi
        <input type="text" inputMode="numeric" pattern="[1-9][0-9]{0,14}"
          value={chatId} onChange={e=>{setChatId(e.target.value);setSaved(false);}}
          placeholder="Contoh: 123456789"
          autoComplete="off" className="work-input mt-1" disabled={busy||!loaded}/>
      </label>
      <label className="flex items-center gap-2 text-xs text-[#d6ddd7]">
        <input type="checkbox" checked={enabled}
          onChange={e=>{setEnabled(e.target.checked);setSaved(false);}}
          disabled={busy||!loaded}/>
        Izinkan notifikasi level spot ke akun Telegram ini
      </label>
      <label className="flex items-start gap-2 rounded-lg border border-[#416252] bg-[#22362e] p-3 text-xs text-[#dceae0]">
        <input type="checkbox" checked={momentumEnabled}
          onChange={e=>{setMomentumEnabled(e.target.checked);setSaved(false);}}
          disabled={busy||!loaded} aria-label="Aktifkan notifikasi momentum Gold"/>
        <span>
          <strong className="block">Tambahan: momentum Gold WATCH (penelitian)</strong>
          <span className="mt-1 block leading-5">
            Beri tahu saat perubahan spot ±0,20% selama 20 sampel satu-menitan
            dikonfirmasi SMA 5/20 dan kualitas data. Maksimal 3 pesan per hari,
            jeda minimal 75 menit. Bukan M15, bukan harga HFM, bukan instruksi BUY/SELL.
          </span>
        </span>
      </label>
      <button type="submit" className="work-button" disabled={busy||!loaded}>
        {busy?<RefreshCw size={14} className="animate-spin"/>:
          <ShieldCheck size={14}/>}
        {busy?"Menyimpan…":"Simpan pengaturan Telegram"}
      </button>
    </form>
    {saved&&<p role="status" className="mt-3 text-xs text-[#c9dfce]">
      Preferensi tersimpan. Status pesan momentum belum diverifikasi;
      bot harus dimulai dari Telegram dan token bot harus diaktifkan
      sebagai secret di Supabase Vault.
    </p>}
    {error&&<p role="alert" className="mt-3 text-xs text-[#f0bdb1]">{error}</p>}
    <p className="mt-3 text-xs leading-5 text-[#aab8b0]">
      Buat bot secara gratis melalui <a target="_blank" rel="noopener noreferrer"
        className="underline" href="https://t.me/BotFather">BotFather resmi</a>,
      kirim /start ke bot, lalu atur token secara privat di Supabase.
      Jangan tempel token bot di chat, repository, atau kolom Chat ID.
      Menyimpan preferensi bukan bukti notifikasi sudah dikirim.
    </p>
  </section>;
}
