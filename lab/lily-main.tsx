import { createRoot } from 'react-dom/client';
import { LilyDog } from '../src/components/LilyDog';
import { SvgDefs } from '../src/components/Paint';
import '../src/styles/components.css';

createRoot(document.getElementById('root')!).render(
  <>
    <SvgDefs />
    <div className="box"><LilyDog mode="idle" prize={false} /></div>
    <div className="box"><LilyDog mode="idle" prize /></div>
  </>,
);
setTimeout(() => (document.title = 'done'), 300);
