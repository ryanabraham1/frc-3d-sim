import { buildTyphoonCad } from './typhoonCadModel';
import type * as THREE from 'three';
import { buildPrestoCad } from './prestoCadModel';
import { buildDomotronCad } from './domotronCadModel';
import { buildSnoopyCad } from './snoopyCadModel';
import { buildRotiCad } from './rotiCadModel';
import { buildNikCad } from './nik1678CadModel';
import { buildRiotCad } from './riot1706CadModel';
import { buildSurgeCad } from './surge3005CadModel';
import { buildUltravioletCad } from './ultraviolet3847CadModel';
import { buildNocturneCad } from './nocturne3467CadModel';
import { buildTwisterCad } from './twister118CadModel';
import { buildRushCad } from './rush27CadModel';
import { buildDopplerCad } from './doppler1690CadModel';
import type { ModelKit, RobotModel } from './models';

/** The builder of a supplied 2024 CAD assembly (meters): one file per robot, with its sources and joints. */
export function buildCrescendoCad(id: string, root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  if (id === 'typhoon-2910') return buildTyphoonCad(root,k,animated);
  if (id === 'presto-6328') return buildPrestoCad(root, k, animated);
  if (id === 'snoopy-6036') return buildSnoopyCad(root, k, animated);
  if (id === 'roti-5940') return buildRotiCad(root, k, animated);
  if (id === 'domotron-604') return buildDomotronCad(root, k, animated);
  if (id === 'nik-1678') return buildNikCad(root, k, animated);
  if (id === 'riot-1706') return buildRiotCad(root, k, animated);
  if (id === 'surge-3005') return buildSurgeCad(root, k, animated);
  if (id === 'ultraviolet-3847') return buildUltravioletCad(root, k, animated);
  if (id === 'nocturne-3467') return buildNocturneCad(root, k, animated);
  if (id === 'twister-118') return buildTwisterCad(root, k, animated);
  if (id === 'gold-rush-27') return buildRushCad(root, k, animated);
  return buildDopplerCad(root, k, animated);
}
