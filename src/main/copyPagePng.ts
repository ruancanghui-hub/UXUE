import { ClipboardItem, clipboard } from 'electron';
import type { PageExportPlan } from '../shared/export';
import type { RenderPagePngResult } from '../shared/workerProtocol';
import type { ImageWorkerClient } from './imageWorkerClient';

export interface CopyPagePngResult {
  width: number;
  height: number;
}

/** 合成整页 PNG 并写入剪贴板（仅图片，不弹框、不建文件夹） */
export async function copyPagePngToClipboard(
  worker: ImageWorkerClient,
  projectDir: string,
  plan: PageExportPlan,
): Promise<CopyPagePngResult> {
  const files = [plan.base?.file, ...plan.layers.map((layer) => layer.file)].filter((f): f is string => !!f);
  if (files.some((file) => file.includes('..') || file.startsWith('/'))) throw new Error('图片路径不合法');

  const rendered = await worker.request<RenderPagePngResult>({
    type: 'renderPagePng',
    dir: projectDir,
    plan,
  });
  const bytes = Buffer.from(rendered.png);
  const blob = new Blob([bytes], { type: 'image/png' });
  await clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  return { width: rendered.width, height: rendered.height };
}
