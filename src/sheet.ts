/** A picture read from its canvas once. Each small read from a canvas costs about as much as reading all of it, and building a town makes hundreds. */
export class Sheet {
  private readonly px: Uint32Array;
  private readonly wide: number;
  private readonly tall: number;
  private readonly pen: CanvasRenderingContext2D;

  constructor(pen: CanvasRenderingContext2D) {
    this.pen = pen;
    this.wide = pen.canvas.width;
    this.tall = pen.canvas.height;
    this.px = new Uint32Array(pen.getImageData(0, 0, this.wide, this.tall).data.buffer);
  }

  /** As the canvas does it, anything past the edge is see-through. */
  getImageData(x: number, y: number, wide: number, tall: number): ImageData {
    const image = new ImageData(wide, tall), to = new Uint32Array(image.data.buffer), from = Math.max(0, x), until = Math.min(this.wide, x + wide);
    if (until > from) for (let r = Math.max(0, -y); r < Math.min(tall, this.tall - y); r++) to.set(this.px.subarray((y + r) * this.wide + from, (y + r) * this.wide + until), r * wide + from - x);
    return image;
  }

  putImageData(image: ImageData, x: number, y: number): void {
    const px = new Uint32Array(image.data.buffer), from = Math.max(0, x), until = Math.min(this.wide, x + image.width);
    if (until > from) for (let r = Math.max(0, -y); r < Math.min(image.height, this.tall - y); r++) this.px.set(px.subarray(r * image.width + from - x, r * image.width + until - x), (y + r) * this.wide + from);
    this.pen.putImageData(image, x, y);
  }
}
