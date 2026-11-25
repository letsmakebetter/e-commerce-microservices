import { Routes, Route } from "react-router-dom"
import Typography from '@mui/material/Typography'
import Layout from './components/layout/Layout'

const App = () => {
    return (
        <Layout>
            <Routes>
                <Route path="/" element={<Typography sx={{ p: 2 }}>Store UI is under construction.</Typography>} />
            </Routes>
        </Layout>
    )
}
export default App
