/**
 * Browser-only HFM historical export validation.
 * Suffix alone is insufficient: .json.gz must have gzip magic bytes.
 * Real integrity/source schema checks remain in parseHfmHistory().
 */
export function classifyHfmHistoryFile(
  name:string,size:number,header:Uint8Array,
):"JSON"|"GZIP"{
  const n=name.toLowerCase();
  if(/\.(partial|crdownload|download)$/.test(n))
    throw Error("File masih berakhiran .partial (unduhan sementara). Pilih file HFM lengkap .json.gz atau .json.");
  const zipped=n.endsWith(".json.gz"),plain=n.endsWith(".json");
  if(!zipped&&!plain)
    throw Error("Format nama file tidak didukung. Pilih histori HFM berakhiran .json.gz atau .json.");
  if(!Number.isFinite(size)||size<=0)
    throw Error("File histori kosong atau ukuran tidak valid.");
  if(size>50*1024*1024)
    throw Error("File melebihi batas 50 MB. Kompres isi JSON dengan gzip asli (.json.gz), bukan hanya mengganti ekstensi.");
  const gz=header[0]===0x1f&&header[1]===0x8b;
  if(zipped){
    if(!gz)throw Error("Nama .json.gz tetapi isi file bukan gzip. Perlu dikompresi ulang secara benar.");
    return "GZIP";
  }
  if(gz)throw Error("File berupa gzip tetapi bernama .json. Gunakan ekstensi .json.gz.");
  let i=header[0]===0xef&&header[1]===0xbb&&header[2]===0xbf?3:0;
  while(i<header.length&&[0x09,0x0a,0x0d,0x20].includes(header[i]))i++;
  if(header[i]!==0x7b)
    throw Error("Isi tidak diawali objek JSON HFM. Pilih berkas ekspor asli.");
  return "JSON";
}
