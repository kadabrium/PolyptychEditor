"use client"
import "./iframe.css"
import Polyptych from "../react_export/Polyptych";


export default function LandingPage() {

  return (<div id="polyptych-landing">
    
    <h2>Hello Polyptych!</h2>
    <Polyptych pageId="demo-greeting" className="app-iframe"/>

</div>);}
