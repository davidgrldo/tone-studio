import {analyze} from './analyzer.js';
self.onmessage = ({data}) => {
  try {
    const result = analyze(data.samples, data.sampleRate, value => self.postMessage({type:'progress', value}));
    self.postMessage({type:'result', result});
  } catch (error) { self.postMessage({type:'error', message:error.message}); }
};
