package com;
import org.junit.jupiter.api.AfterEach;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.chrome.ChromeDriver;
import org.openqa.selenium.chrome.ChromeOptions;

public class SeleniumTests {

    // creates our selenium driver for initialization and testing
    WebDriver driver;

    /**
        * Basic setup for running our selenium tests for chrome-extension
        *
        * @author Nathan Kavan
    */
    @BeforeEach
    public void setUp() throws Exception {
        ChromeOptions options = new ChromeOptions();
        
        // don't have screen access in CI/CD, so we need to run in headless mode
        // this means that no browser window will be displayed, but the tests can run using computation
        options.addArguments("--headless=new");
        
        // bypassing restricted shared memory usage (chrome has small limits would could crash testing)
        options.addArguments("--disable-dev-shm-usage");
        
        // chrome runs in a sandbox for virus protection, which we disable since our envrionment is already sandboxed
        options.addArguments("--no-sandbox");
        
        // setting default window size to ensure consistent element visibility between our vision and CI/CD
        options.addArguments("--window-size=1920,1080");

        // initialize the driver with our CI/CD options toggled, we can now test
        driver = new ChromeDriver(options);
    }

    /**
        * Basic sample test that always returns true to verify the framework is running
        *
        * @author Nathan Kavan
    */
    @Test
    public void testInjectedToDoList() {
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