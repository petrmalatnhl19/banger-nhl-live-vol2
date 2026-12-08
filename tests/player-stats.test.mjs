import test from 'node:test';import assert from 'node:assert/strict';import {normalize,seasonId} from '../scripts/refresh-player-stats.mjs';
const a={playerId:1,skaterFullName:'Test Skater',teamAbbrevs:'DAL',gamesPlayed:5,points:7,goals:3,assists:4,shots:20,timeOnIcePerGame:1200,plusMinus:2};
const rt={playerId:1,hits:4,blockedShots:6};const bio={playerId:1,birthCountryCode:'CZE'};
const g={playerId:2,goalieFullName:'Test Goalie',teamAbbrevs:'COL',gamesPlayed:3,wins:2,savePct:.91,goalsAgainstAverage:2.5,shutouts:0};
const gb={playerId:2,birthCountryCode:'CAN'};
const make=(r=rt,b=bio)=>normalize([a],[r],[b],[g],[gb],20262027,new Date('2026-12-08'));
test('season',()=>assert.equal(seasonId(new Date('2026-12-08')),20262027));
test('ID join and metrics',()=>{const d=make();assert.equal(d.skaters[0].hits,4);assert.equal(d.skaters[0].blockedShots,6);assert.equal(d.skaters[0].timeOnIcePerGame,1200);assert.equal(d.skaters[0].country,'CZE');assert.equal(d.goalies[0].savePctg,.91)});
test('missing metrics rejected',()=>assert.throws(()=>make({...rt,blockedShots:null})));
test('missing country rejected',()=>assert.throws(()=>make(rt,{playerId:1})));
test('mismatched player IDs rejected',()=>assert.throws(()=>make({...rt,playerId:3})));

test('official positions preserved and unknown remains null',()=>{assert.equal(normalize([{...a,positionCode:'D'}],[rt],[bio],[g],[gb],20262027).skaters[0].position,'D');assert.equal(make().skaters[0].position,null)});
