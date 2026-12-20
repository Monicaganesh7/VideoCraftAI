import React from 'react';
import {Composition,registerRoot} from 'remotion';
import original from '../../fixtures/water-cycle.json' with {type:'json'};
import atlas from '../../fixtures/water-atlas.json' with {type:'json'};
import exchange from '../../fixtures/api-exchange.json' with {type:'json'};
import atlasP12 from '../../fixtures/water-atlas-p12.json' with {type:'json'};
import exchangeP12 from '../../fixtures/api-exchange-p12.json' with {type:'json'};
import {planSchema} from '../contracts/plan.ts';
import {compileSynthetic} from '../timing/synthetic.ts';
import {Film} from './Film.tsx';
function Root(){return <>{Object.entries({Fixture:original,WaterAtlas:atlas,ApiExchange:exchange,WaterAtlasP12:atlasP12,ApiExchangeP12:exchangeP12}).map(([id,draft])=>{
 const plan=planSchema.parse({...draft,ownerId:'local',projectId:'studio',versionId:'preview',parentVersionId:null});
 return <Composition key={id} id={id} component={Film} width={1080} height={1920} fps={30} durationInFrames={compileSynthetic(plan).totalFrames} defaultProps={{plan}} calculateMetadata={({props})=>({durationInFrames:compileSynthetic(props.plan).totalFrames})}/>;
})}</>;}
registerRoot(Root);
