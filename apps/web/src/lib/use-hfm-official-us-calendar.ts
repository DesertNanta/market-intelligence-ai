"use client";

/**
 * Single authenticated official calendar feed shared by the MT5 technical
 * panel and the M5 research panel. Never supplies a live news/order signal.
 * Staleness is re-evaluated by assessUsNewsGuard against a moving clock.
 */
import {useEffect,useState} from "react";
import type {UsMacroCalendar} from "./us-macro-high-impact";

export function useHfmOfficialUsCalendar(enabled:boolean):UsMacroCalendar|null{
  const [calendar,setCalendar]=useState<UsMacroCalendar|null>(null);
  useEffect(()=>{
    if(!enabled)return;
    let alive=true,working=false;
    const poll=async()=>{
      if(!alive||working||document.visibilityState!=="visible")return;
      working=true;
      try{
        const response=await fetch("/api/macro/us-high-impact",{
          method:"GET",credentials:"same-origin",cache:"no-store",
          headers:{Accept:"application/json"},signal:AbortSignal.timeout(11000),
        });
        const payload=await response.json() as {
          ok?:boolean;calendar?:UsMacroCalendar;
          tradeReady?:boolean;liveReleaseFeed?:boolean;
        };
        if(!response.ok||payload.ok!==true||!payload.calendar||
           payload.calendar.source!=="OFFICIAL_BLS_FED"||
           !["AVAILABLE","UNAVAILABLE"].includes(payload.calendar.status)||
           !Array.isArray(payload.calendar.events)||
           payload.tradeReady!==false||payload.liveReleaseFeed!==false)
          throw Error("Official US calendar is unverified");
        if(alive)setCalendar(payload.calendar);
      }catch{
        if(alive)setCalendar(null); // NEVER keep a seemingly cleared stale source.
      }finally{working=false;}
    };
    void poll();
    const timer=window.setInterval(()=>{void poll();},5*60_000);
    const resume=()=>{if(document.visibilityState==="visible")void poll();};
    document.addEventListener("visibilitychange",resume);
    return ()=>{
      alive=false;window.clearInterval(timer);
      document.removeEventListener("visibilitychange",resume);
    };
  },[enabled]);
  return enabled?calendar:null;
}
