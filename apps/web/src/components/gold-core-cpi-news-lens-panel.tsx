"use client";
import {GoldHighImpactNewsAnalyzerPanel}
  from "@/components/gold-high-impact-news-analyzer-panel";

/** Backward-compatible export for old workspace imports.
 * All Core CPI m/m surprise logic now belongs to the unified
 * high-impact event selector; never render a second CPI-only dashboard
 * or fire a second optional Economic Events provider request.
 */
export function GoldCoreCpiNewsLensPanel(){
  return <GoldHighImpactNewsAnalyzerPanel/>;
}
