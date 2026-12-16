// Integrated loudness for the volume engine's mono and stereo layouts only.
function section(rate: number, shelf: boolean) {
  const k = Math.tan(Math.PI * (shelf ? 1681.974450955533 : 38.13547087602444) / rate);
  const q = shelf ? 0.7071752369554196 : 0.5003270373238773;
  const d = 1 + k/q + k*k;
  const a1 = 2*(k*k-1)/d, a2 = (1-k/q+k*k)/d;
  const h = 10 ** (3.999843853973347/20), b = h ** 0.4996667741545416;
  const b0 = shelf ? (h+b*k/q+k*k)/d : 1;
  const b1 = shelf ? 2*(k*k-h)/d : -2;
  const b2 = shelf ? (h-b*k/q+k*k)/d : 1;
  let z1 = 0, z2 = 0;
  return (x: number) => {
    const y = b0*x + z1;
    z1 = b1*x - a1*y + z2;
    z2 = b2*x - a2*y;
    return y;
  };
}

export function integratedMeter(rate: number, channels: number) {
  if (![44100,48000].includes(rate) || ![1,2].includes(channels)) throw new RangeError();
  const filters = Array.from({length:channels}, () => {
    const shelf = section(rate,true), highpass = section(rate,false);
    return (x:number) => highpass(shelf(x));
  });
  const hop = rate/10 * channels;
  const ring = new Float64Array(4), blocks:number[] = [];
  let pos = 0, count = 0, sum = 0;
  return {
    add(data:Float32Array) {
      if (data.length % channels) throw new RangeError();
      for (let i=0;i<data.length;i++) {
        const y = filters[i%channels]!(data[i]!);
        sum += y*y;
        if (++pos === hop) {
          ring[count++%4] = sum;
          if (count >= 4) blocks.push((ring[0]!+ring[1]!+ring[2]!+ring[3]!)/(0.4*rate));
          sum = pos = 0;
        }
      }
    },
    read() {
      const absolute = 10 ** ((-70+0.691)/10);
      function mean(threshold:number) {
        let n=0, energy=0;
        for (const e of blocks) if (e>threshold) { n++; energy+=e; }
        return n ? energy/n : 0;
      }
      const gated = mean(Math.max(absolute,mean(absolute)/10));
      return gated ? -0.691+10*Math.log10(gated) : null;
    },
  };
}
