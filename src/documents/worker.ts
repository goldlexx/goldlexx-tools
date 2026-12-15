import { DocumentError, documentError, documentLimits, validatePdfInputs, safeArtifactName, type DocumentCommand, type DocumentEvent } from './contracts.ts';
import { loadPdfLib, loadQpdfFactory } from './engines.ts';
import { isSecurityDocumentId, isOverlayDocumentId } from './registry.ts';
import { executeBasicPdf } from './qpdf-operations.ts';
// A fresh dedicated Worker per operation; diagnostic retained for D1 regression.
// Each dispatcher run gets a new dedicated Worker; terminate releases parser memory.
let started = false;
self.addEventListener('message', async (event: MessageEvent<DocumentCommand>) => {
  if (started || event.data?.type !== 'run') return;
  started = true;
  const job = event.data.job;
  const emit = (message: DocumentEvent) => self.postMessage(message);
  try {
    if (job.operation !== 'inspect') {
      if(job.operation==='pdf-form-inspect'||job.operation==='pdf-fill-form'){
        if(job.files.length!==1||job.files[0].size>25*1024*1024)throw new DocumentError('input-limit');
        const {factory,wasmUrl}=await loadQpdfFactory();
        const progress=(p:import('./contracts.ts').DocumentProgress)=>emit({id:job.id,type:'progress',progress:p});
        const file=job.files[0];
        const {inspectFormPrototype,executeFormPrototype}=await import('./form-prototype.ts');
        if(job.operation==='pdf-form-inspect'){
          await executeBasicPdf({id:job.id,operation:'pdf-info',files:[file],options:{}},factory,wasmUrl,progress);
          const formFields=await inspectFormPrototype(new Uint8Array(await file.arrayBuffer()));
          emit({id:job.id,type:'complete',result:{artifacts:[],formFields}});return;
        }
        const {createVerifiedFormFont}=await import('./form-font.ts');
        const fontUrl=new URL(import.meta.env.BASE_URL+'pdf-engines/pdfjs/standard_fonts/LiberationSans-Regular.ttf',self.location.origin);
        const response=await fetch(fontUrl,{credentials:'same-origin'});
        if(!response.ok)throw new DocumentError('engine-unavailable');
        const provider=await createVerifiedFormFont(new Uint8Array(await response.arrayBuffer()));
        const output=await executeFormPrototype(file,job.options.edits,factory,wasmUrl,progress,provider);
        const name=safeArtifactName(file.name.replace(/\.pdf$/i,'')).slice(0,110)+'-filled.pdf';
        emit({id:job.id,type:'complete',result:{artifacts:[{name,blob:output}]}});return;
      }
      if(job.operation==='pdf-crop'){
        const {factory,wasmUrl}=await loadQpdfFactory();
        const {executeCropPdf}=await import('./crop-operations.ts');
        const result=await executeCropPdf(job,factory,wasmUrl,progress=>emit({id:job.id,type:'progress',progress}));
        emit({id:job.id,type:'complete',result});return;
      }
      if(isOverlayDocumentId(job.operation)){
        const {factory,wasmUrl}=await loadQpdfFactory();
        const {executeOverlayPdf}=await import('./overlay-operations.ts');
        const result=await executeOverlayPdf(job,factory,wasmUrl,progress=>emit({id:job.id,type:'progress',progress}));
        emit({id:job.id,type:'complete',result});return;
      }
      if (isSecurityDocumentId(job.operation)) {
        const { factory, wasmUrl } = await loadQpdfFactory();
        const { executeSecurityPdf } = await import('./security-operations.ts');
        const result = await executeSecurityPdf(job, factory, wasmUrl, progress => emit({id:job.id,type:'progress',progress}));
        emit({id:job.id,type:'complete',result}); return;
      }
      if (!['pdf-info','pdf-merge','pdf-split','pdf-rotate','pdf-organize'].includes(job.operation)) throw new DocumentError('unsupported');
      const { factory, wasmUrl } = await loadQpdfFactory();
      const result = await executeBasicPdf(job, factory, wasmUrl, progress => emit({id:job.id,type:'progress',progress}));
      emit({id:job.id,type:'complete',result}); return;
    }
    if (job.files.length !== 1) throw new DocumentError('input-limit');
    emit({ id: job.id, type: 'progress', progress: { stage: 'read', completed: 0, total: null } });
    await validatePdfInputs(job.files);
    const bytes = await job.files[0].arrayBuffer();
    emit({ id: job.id, type: 'progress', progress: { stage: 'engine', completed: 0, total: null } });
    const { PDFDocument } = await loadPdfLib();
    const pageCount = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: false, throwOnInvalidObject: true })
      .then(doc => doc.getPageCount())
      .catch((e: unknown) => {
        if (e instanceof Error && (e.name === 'EncryptedPDFError' || /encrypted/i.test(e.message))) throw new DocumentError('password-required');
        throw new DocumentError('invalid-pdf');
      });
    if (pageCount < 1 || pageCount > documentLimits.pages) throw new DocumentError('page-limit');
    emit({ id: job.id, type: 'complete', result: { pageCount, artifacts: [] } });
  } catch (error) { emit({ id: job.id, type: 'error', code: documentError(error) }); }
});
