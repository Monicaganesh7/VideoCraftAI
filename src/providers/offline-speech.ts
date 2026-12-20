import {execFileSync} from 'node:child_process';
import {mkdtemp,writeFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {mediaBin,decodePcm,waveFromPcm} from '../validation/audio.ts';

// Deliberately test-only: independently synthesized word clips provide measured
// clip boundaries. These are mock character intervals, not real phoneme alignment.
export async function offlineSpeech(text:string,voiceId:string){
  const tokens=[...text.matchAll(/\S+/gu)];
  const temp=await mkdtemp(path.join(tmpdir(),'videocraft-speech-'));
  try{
    const request=path.join(temp,'request.json');
    await writeFile(request,JSON.stringify({voice:voiceId,words:tokens.map(m=>m[0])}));
    execFileSync('powershell.exe',['-NoProfile','-File',path.resolve('src/providers/offline-speech.ps1'),'-InputJson',request,'-OutputDirectory',temp],{timeout:120000,stdio:'pipe'});
    const chunks:Buffer[]=[];
    let samples=0;
    const starts:number[]=[],ends:number[]=[],characters:string[]=[];
    let offset=0;
    for(const [i,token] of tokens.entries()){
      const pcm=decodePcm(path.join(temp,'word-'+i+'.wav'));
      const start=samples/44100; samples+=pcm.length/2; const end=samples/44100;
      for(const char of Array.from(text.slice(offset,token.index))){characters.push(char);starts.push(start);ends.push(start);}
      for(const char of Array.from(token[0])){characters.push(char);starts.push(start);ends.push(end);}
      offset=token.index+token[0].length;chunks.push(pcm);
    }
    for(const char of Array.from(text.slice(offset))){characters.push(char);starts.push(samples/44100);ends.push(samples/44100);}
    const output=path.join(temp,'speech.mp3');
    execFileSync(path.join(mediaBin,'ffmpeg.exe'),['-v','error','-f','wav','-i','pipe:0','-c:a','libmp3lame','-b:a','128k',output],{input:waveFromPcm(Buffer.concat(chunks))});
    const audio=await readFile(output);
    return JSON.stringify({audio_base64:audio.toString('base64'),alignment:{characters,character_start_times_seconds:starts,character_end_times_seconds:ends},normalized_alignment:null});
  }finally{await rm(temp,{recursive:true,force:true});}
}
