import {execFileSync} from 'node:child_process';
import path from 'node:path';
export const mediaBin=path.resolve('node_modules/@remotion/compositor-win32-x64-msvc');
export function pcmFromWave(wav:Buffer){
 if(wav.toString('ascii',0,4)!=='RIFF'||wav.toString('ascii',8,12)!=='WAVE')throw Error('Expected PCM WAVE');
 let format=false;
 for(let offset=12;offset+8<=wav.length;){
   const kind=wav.toString('ascii',offset,offset+4),size=wav.readUInt32LE(offset+4),start=offset+8;
   if(kind==='fmt '){
     format=size>=16&&wav.readUInt16LE(start)===1&&wav.readUInt16LE(start+2)===1&&wav.readUInt32LE(start+4)===44100&&wav.readUInt16LE(start+14)===16;
   }
   if(kind==='data'){
     if(!format)throw Error('Unexpected decoded PCM profile');
     const data=wav.subarray(start,size===0xffffffff?wav.length:Math.min(start+size,wav.length));
     if(!data.length||data.length%2)throw Error('Invalid decoded PCM data');
     return data;
   }
   offset=start+size+(size%2);
 }
 throw Error('WAVE data missing');
}
export function waveFromPcm(pcm:Buffer){
 const header=Buffer.alloc(44);
 header.write('RIFF');header.writeUInt32LE(pcm.length+36,4);header.write('WAVEfmt ',8);header.writeUInt32LE(16,16);
 header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);header.writeUInt32LE(44100,24);header.writeUInt32LE(88200,28);
 header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(pcm.length,40);
 return Buffer.concat([header,pcm]);
}
export function decodePcm(input:Buffer|string){
 const args=typeof input==='string'?['-i',input]:['-f','mp3','-i','pipe:0'];
 const wav=execFileSync(path.join(mediaBin,'ffmpeg.exe'),['-v','error','-xerror',...args,'-vn','-ac','1','-ar','44100','-f','wav','-c:a','pcm_s16le','pipe:1'],
   {input:typeof input==='string'?undefined:input,maxBuffer:10*1024*1024});
 return pcmFromWave(wav);
}
export function decodedAudioSeconds(audio:Buffer){
 const decoded=decodePcm(audio);
 if(decoded.length>90*44100*2||!decoded.some(byte=>byte!==0))throw Error('Invalid or silent decoded speech');
 return decoded.length/88200;
}
