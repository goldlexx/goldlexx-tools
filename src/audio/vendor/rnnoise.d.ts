export type RNNoiseModule={HEAPF32:Float32Array;_malloc(bytes:number):number;_free(ptr:number):void;_rnnoise_create(model:number):number;_rnnoise_destroy(state:number):void;_rnnoise_process_frame(state:number,output:number,input:number):number};
export default function create(options:{wasmBinary:ArrayBuffer}):Promise<RNNoiseModule>;
