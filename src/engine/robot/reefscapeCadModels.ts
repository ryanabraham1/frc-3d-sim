import type * as THREE from 'three';
import { buildSpectreCad } from './spectreCadModel';
import { buildTaiyakiCad } from './taiyakiCadModel';
import { buildWispCad } from './wispCadModel';
import { buildSingularityCad } from './singularityCadModel';
import { buildWildstangCad } from './wildstangCadModel';
import { buildRelayCad } from './relayCadModel';
import { buildFireflyCad } from './fireflyCadModel';
import { buildWhisperCad } from './whisperCadModel';
import { buildZumaCad } from './zumaCadModel';
import { buildSubzeroCad } from './subzeroCadModel';
import { buildSublimeCad } from './sublimeCadModel';
import { buildRedundancyCad } from './redundancyCadModel';
import { buildQuixilverCad } from './quixilverCadModel';
import type { ModelKit, RobotModel } from './models';

/** The supplied 2025 assemblies: one rig per robot, each in its own file with its sources. */
export function buildReefscapeCad(id: string, root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  if(id==='spectre-2910')return buildSpectreCad(root,k,animated);
  if(id==='taiyaki-5940')return buildTaiyakiCad(root,k,animated);
  if(id==='wisp-422')return buildWispCad(root,k,animated);
  if(id==='singularity-1706')return buildSingularityCad(root,k,animated);
  if(id==='relay-3005')return buildRelayCad(root,k,animated);
  if(id==='redundancy-190')return buildRedundancyCad(root,k,animated);
  if(id==='firefly-118')return buildFireflyCad(root,k,animated);
  if(id==='whisper-1690')return buildWhisperCad(root,k,animated);
  if(id==='sublime-1678')return buildSublimeCad(root,k,animated);
  if(id==='wildstang-111')return buildWildstangCad(root,k,animated);
  if(id==='subzero-1778')return buildSubzeroCad(root,k,animated);
  if(id==='zuma-581')return buildZumaCad(root,k,animated);
  if(id==='quixilver-604-2025')return buildQuixilverCad(root,k,animated);
  throw new Error(`No CAD rig for ${id}`);
}
