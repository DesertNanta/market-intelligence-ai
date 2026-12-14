import type {MetadataRoute} from "next";
export default function manifest():MetadataRoute.Manifest{
  return {
    name:"Market Intelligence AI",
    short_name:"MarketIntel",
    description:"Personal market research, cloud Gold spot and manual broker trading desk.",
    start_url:"/workspace/mobile",
    scope:"/workspace/",
    display:"standalone",
    orientation:"portrait",
    background_color:"#11161b",
    theme_color:"#11161b",
    icons:[{src:"/mobile-icon.svg",type:"image/svg+xml",
      sizes:"any",purpose:"any maskable"}],
  };
}
