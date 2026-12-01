/*
 * The only file in the kit that imports the router. react-router is a loose peer dependency (>=7 <9): Ohmwork
 * and Headroom run react-router 7 (react-router-dom 7 would re-export the same package), so these hooks read the
 * same router the course mounted; Turnery runs react-router 8 with a data router, where the same hooks work unchanged. The kit
 * only uses what both versions share: Link, Outlet and a few hooks. If a later version renames one, this file is
 * the one place to adapt.
 */
export { Link, Outlet, useHref, useLocation, useNavigate, useNavigationType, useParams, useSearchParams } from "react-router"
// for the testing entry: a course's tests render kit pages at a given address
export { MemoryRouter, Route, Routes } from "react-router"
