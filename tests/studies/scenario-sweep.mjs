// Run from the project root with Node 24: node tests/studies/scenario-sweep.mjs
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { ALL_CONDITIONS, DEFAULT_CONFIG } from '../../src/engine/types.ts'
import { PalimpsestSimulation, runLockedExperimentSuite } from '../../src/engine/simulation.ts'
import { getPresetById } from '../../src/ui/presets.ts'

const out = 'test-results/scenarios'
mkdirSync(out, {recursive:true})
const save = (name, data) => writeFileSync(out + '/' + name + '.json', JSON.stringify(data, null, 2))
const failures = []
const counts = {}
function check(group, id, action) {
  counts[group] = (counts[group] ?? 0) + 1
  try { action() } catch (err) { failures.push({group,id,reason:err.stack.slice(0,650)}) }
}
const base = {...getPresetById('ancestral_memory').config, mode:'locked_experiment'}
const profiles = {
  default: {}, short: {trainingStepsPerGen:100}, long: {trainingStepsPerGen:4000},
  pair: {numSenders:1,numReceivers:1}, crowd:{numSenders:12,numReceivers:12}, crowdLong:{numSenders:12,numReceivers:12,trainingStepsPerGen:10000},
  asymmetric:{numSenders:1,numReceivers:8}, bottleneck:{numStates:8,numSymbols:2},
  surplus:{numStates:2,numSymbols:8}, large:{numStates:8,numSymbols:8},
  exploreAll:{explorationRate:1}, noExploration:{explorationRate:0},
  tinyReplay:{archiveCapacity:10}, tinyOnce:{archiveCapacity:10,archiveExposureMode:'single_pass'},
  noExposure:{archiveExposureSteps:0}, erased:{archiveDeletionFraction:1},
  fixed:{agentArchitecture:'fixed_optimal_policy'}, slowLearning:{learningRate:0.005,archiveLearningRate:0.005},
  longLineage:{generations:20,trainingStepsPerGen:200,evaluationStepsPerGen:100}
}
const summary = {}, trials = []
for (const [name, overrides] of Object.entries(profiles)) {
  const baseConfig = {...base,...overrides}
  const suite = runLockedExperimentSuite({baseSeed:1988,trialsPerCondition:20,pairedSeeds:true,conditions:ALL_CONDITIONS,baseConfig})
  summary[name] = suite.aggregates.map(a => [a.condition,a.postGenEarlyAccuracyMean,a.finalEvalAccuracyMean,a.postGenCompatibilityPrevMean,a.finalAblatedAccuracyMean,a.convergedFraction])
  for (const trial of suite.trials) {
    const {condition,seed,trialIndex,generations:g} = trial
    const ref = suite.trials.find(t=>t.trialIndex === trialIndex && t.condition === 'no_archive')
    const post = g.slice(1)
    trials.push([name,condition,trialIndex,seed,post.reduce((a,x)=>a+x.earlyTrainingAccuracy,0)/post.length,g.at(-1).evalAccuracy,post.reduce((a,x)=>a+x.compatibilityWithPrev,0)/post.length,g.at(-1).ablatedAccuracy])
    check('paired', [name,condition,seed], () => {
      assert.equal(seed,ref.seed)
      assert.equal(g.length,baseConfig.generations)
      for (const [i,x] of g.entries()) {
        assert.equal(x.generation,i)
        assert.equal(x.chanceBaseline,1/baseConfig.numStates)
        assert.equal(x.evalSampleCount,baseConfig.evaluationStepsPerGen)
        for (const v of [x.evalAccuracy,x.ablatedAccuracy,x.normalizedMutualInformation,x.trainingMeanAccuracy])
          assert(v>=0 && v<=1+1e-10)
        if (!i || (name==='erased' && condition==='partial_deletion') || (name==='noExposure' && condition!=='direct_state_transfer')) {
          const y=ref.generations[i]
          assert.deepEqual(x.distribution,y.distribution)
          assert.deepEqual(x.learningCurve,y.learningCurve)
          assert.equal(x.ablatedAccuracy,y.ablatedAccuracy)
        }
        if(name==='fixed') assert.equal(x.evalAccuracy,1)
      }
    })
  }
}
save('profiles',{base,profiles,summary,columns:['condition','early','final','compatibility','ablated','converged']})
writeFileSync(out+'/trials.csv',['profile,condition,trial,seed,early,final,compatibility,ablated',...trials.map(t=>t.join(','))].join('\n')+'\n')

// All 49 target/message cardinalities crossed with every condition and both exposure policies.
let index=0
for(let states=2;states<=8;states++) for(let symbols=2;symbols<=8;symbols++)
for(const agentArchitecture of ['tabular_q','fixed_optimal_policy'])
for(const condition of ALL_CONDITIONS) for(const archiveExposureMode of ['single_pass','fixed_updates']) {
  const i=index++
  const cfg={...DEFAULT_CONFIG,condition,archiveExposureMode,numStates:states,numSymbols:symbols,
    seed:[1,4294967295,1988,i+1][i%4],numSenders:1+i%12,numReceivers:12-i%12,
    agentArchitecture,
    generations:3,trainingStepsPerGen:31,evaluationStepsPerGen:23,archiveCapacity:13,archiveExposureSteps:27,
    archiveDeletionFraction:[0,0.5,0.99,1][(states+symbols)%4],learningRate:i%2?1:0.005,
    explorationRate:[0,1,0.5][i%3],initialQValue:i%2?0:1}
  check('grid',cfg,()=>{
    const sim=new PalimpsestSimulation(cfg)
    const gs=sim.runToCompletion()
    const replay=new PalimpsestSimulation({...cfg,recordRawObservations:false,mode:'locked_experiment'})
    while(!replay.getIsComplete()) replay.stepMany(7,0)
    assert.deepEqual(replay.getCompletedGenerations(),gs)
    assert.equal(replay.getRawObservations().length,0)
    const raw=sim.getRawObservations()
    assert.equal(raw.length,3*(31+2*23))
    let total=0
    for(const g of gs) {
      const records=!g.generation || ['no_archive','direct_state_transfer'].includes(condition)?0:
        condition==='partial_deletion'?Math.round(13*(1-cfg.archiveDeletionFraction)):13
      const updates=records && (archiveExposureMode==='single_pass'?records:27)
      assert.equal(g.archiveRecordCount,records)
      assert.equal(g.archiveExposureApplied,updates)
      assert.equal(g.uniqueArchiveRecordsExposed,records)
      total+=31+updates
      const rows=raw.filter(o=>o.generation===g.generation)
      for(const o of rows) {
        assert.equal(o.reward,Number(o.targetState===o.receiverGuess))
        if(!o.ablated) assert.equal(o.transmittedSymbol,o.deliveredSymbol)
        if(cfg.agentArchitecture==='fixed_optimal_policy') {
          assert.equal(o.transmittedSymbol,o.targetState%symbols)
          assert.equal(o.receiverGuess,o.deliveredSymbol%states)
        }
      }
      const normal=rows.filter(o=>o.phase==='evaluation'&&!o.ablated)
      const random=rows.filter(o=>o.ablated)
      assert.deepEqual(normal.map(o=>o.targetState),random.map(o=>o.targetState))
      const mean=a=>a.filter(o=>o.receiverGuess===o.targetState).length/a.length
      assert.equal(mean(normal),g.evalAccuracy)
      assert.equal(mean(random),g.ablatedAccuracy)
      assert.equal(mean(rows.filter(o=>o.phase==='training')),g.trainingMeanAccuracy)
    }
    assert.equal(sim.getSnapshot().globalStep,total)
  })
}
check('maximum','all upper bounds',()=>{
  const sim=new PalimpsestSimulation({...DEFAULT_CONFIG,seed:4294967295,numStates:8,numSymbols:8,
    numSenders:12,numReceivers:12,generations:20,trainingStepsPerGen:10000,evaluationStepsPerGen:4000,
    archiveCapacity:4000,archiveExposureSteps:4000})
  sim.runToCompletion()
  const b=sim.buildExportBundle()
  assert.equal(b.generations.length,20)
  assert.equal(sim.getSnapshot().globalStep,276000)
  assert.equal(b.rawObservations.length,50000)
  assert.equal(b.rawObservationsDropped,310000)
  assert.equal(b.rawObservationsTruncated,true)
})
save('checks',{counts,failures})
console.log(counts,failures.length,failures[0])
if(failures.length) process.exitCode=1
