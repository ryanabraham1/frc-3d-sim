/**
 * The first 64 codes of the AprilTag 36h11 family (the family FRC fields use), as 36-bit numbers: the 6x6 data cells
 * read row by row from the top-left, most significant bit first, 1 = white. Generated from OpenCV's
 * DICT_APRILTAG_36h11 (cv2.aruco, identical to the AprilTag library's tag36h11 images).
 */
export const TAG36H11: readonly number[] = [
  0x21a146bab, 0x92d18fe9b, 0x7089014bb, 0x193979e27, 0x44153d3d7, 0x35cd5b8cf,
  0xa10ba56a0, 0x2b874a608, 0xb57fb8d44, 0x4e20b5a64, 0x61d897f2c, 0xab3469ffc,
  0x594ca45c2, 0xfa1c2d2e2, 0x97c24b972, 0x75928624a, 0x1caafe99a, 0x3236ddc16,
  0x884e527d6, 0x5771a8c7e, 0xf52925b81, 0x2e59cc1a1, 0x7fa58ab31, 0xeb43384f9,
  0x3913d5345, 0xd79b1a3b5, 0x0dfbe768d, 0x5cd7a031d, 0xb9c8f7a4b, 0x46987e06b,
  0x6e0c5d527, 0x5bc567bb4, 0x1e6302bc2, 0x8ac7d046a, 0xa65fe2326, 0x5400eb616,
  0xf7a066836, 0x2dd0afdf6, 0x3b9cb60b1, 0xad6a1caf9, 0x93b62efb5, 0xbb210d93d,
  0xdee55094b, 0xa0cd1479b, 0x2a23abb27, 0x4f67f4b5f, 0x58a815818, 0x743427d64,
  0x1dec40874, 0x892ab3a02, 0x38d5742ee, 0x0c43567a1, 0x5db311cb1, 0xc957ca1f9,
  0xa22457823, 0x29ace98f3, 0xccc52c528, 0xda8b3578c, 0xd5b4b9e36, 0xac9cdd3ce,
  0xcbdaa8391, 0x1986256b1, 0xbae6cc889, 0xdf91b10e5,
];

/** Data cell (row, col) of tag `id`, 0..5 from the top-left: true = white. */
export function tag36h11Cell(id: number, row: number, col: number): boolean {
  const code = TAG36H11[id];
  if (code === undefined) throw new Error(`tag36h11 id ${id} not in table`);
  const bit = 35 - (row * 6 + col);
  return Math.floor(code / 2 ** bit) % 2 === 1;
}
