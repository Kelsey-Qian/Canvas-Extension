package com;
import java.net.URL;

import org.junit.jupiter.api.AfterEach;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.chrome.ChromeOptions;
import org.openqa.selenium.remote.RemoteWebDriver;

public class CanvasExtensionTest {

    WebDriver driver;

    /**
        * Basic setup for running our selenium tests for chrome-extension
        *
        * @author Nathan Kavan
    */
    @BeforeEach
    public void setUp() throws Exception {
        ChromeOptions options = new ChromeOptions();
        
        // loading our chrome extension from docker mounted path
        options.addArguments("load-extension=/extension"); 
        
        // connect driver to the selenium container running via docker
        driver = new RemoteWebDriver(new URL("http://localhost:4444"), options);
    }

    /**
        * Basic sample test that always returns true to verify the framework is running
        *
        * @author Nathan Kavan
    */
    @Test
    public void myFirstTest() {
        assertTrue(true); 
    }

    /**
        * Basic tear down for running quitting our selenium driver to close properly
        *
        * @author Nathan Kavan
    */
    @AfterEach
    public void tearDown() {
        if (driver != null) {
            driver.quit();
        }
    }
}