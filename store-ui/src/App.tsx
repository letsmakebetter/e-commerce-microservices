import { Routes, Route } from "react-router-dom"
import Home from './pages/Home/Home'
import Product from './pages/Product/Product'
import Cart from './pages/Cart/Cart'
import Checkout from './pages/Checkout/Checkout'
import Login from './pages/Login/Login'
import Orders from './pages/Orders/Orders'
import Invoice from './pages/Invoice/Invoice'
import Notifications from './pages/Notifications/Notifications'
import Search from './pages/Search/Search'
import Layout from './components/layout/Layout'

const App = () => {
    return (
        <Layout>
            <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/product/:id" element={<Product />} />
                <Route path="/cart" element={<Cart />} />
                <Route path="/search" element={<Search />} />
                <Route path="/login" element={<Login key="login" />} />
                <Route path="/register" element={<Login key="register" createAccount />} />
                <Route path="/checkout" element={<Checkout />} />
                <Route path="/orders" element={<Orders />} />
                <Route path="/orders/:id/invoice" element={<Invoice />} />
                <Route path="/notifications" element={<Notifications />} />
            </Routes>
        </Layout>
    )
}
export default App
