
// calls server path and returns iframe wrapped element.
// uses path relative to site: the browser fills in the root domain
// as the same one serving the importing page ie. the same Express.
// Sites with a separate frontend server/top level host (eg. Next) needs a reroute.

export default function Polyptych({ pageId }: { pageId: string }) {
  return (<div>
    <iframe title="Polyptych code editor" width="960" height="540"
      src={`/api/polyptych/assets/editor/?pageId=${encodeURIComponent(pageId)}`}></iframe>

</div>);}
