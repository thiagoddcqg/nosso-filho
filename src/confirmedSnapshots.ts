// A coleção inteira só é reconciliada em memória após uma reconexão ou um
// snapshot provisório ignorado. Nenhuma leitura adicional é solicitada.
type Metadata = {fromCache:boolean;hasPendingWrites:boolean}
export function confirmedSnapshotMode(){
  let rebuild=true
  return (metadata:Metadata):'wait'|'replace'|'incremental' => {
    if(metadata.fromCache||metadata.hasPendingWrites){rebuild=true;return 'wait'}
    if(rebuild){rebuild=false;return 'replace'}
    return 'incremental'
  }
}
