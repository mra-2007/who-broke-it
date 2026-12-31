import { createRoot } from 'react-dom/client'
import '@fontsource-variable/archivo/wdth.css'
import './styles.css'
import { followPointer } from './ui/motion.jsx'
import { App } from './App.jsx'

followPointer()
createRoot(document.getElementById('root')).render(<App />)
