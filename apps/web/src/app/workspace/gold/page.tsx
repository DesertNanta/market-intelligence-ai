import {redirect} from "next/navigation";
export const metadata={title:"News High Impact XAUUSD | Market Intelligence AI"};
/** Historical Gold route is retained only as a redirect to news. */
export default function GoldAnalysisPage(){redirect("/workspace/gold/news");}
