package com;
import org.junit.jupiter.api.AfterEach;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.chrome.ChromeDriver;
import org.openqa.selenium.chrome.ChromeOptions;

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
        
        // 1. Run in headless mode (the modern Selenium 4 way)
        options.addArguments("--headless=new");
        
        // 2. Overcome limited resource problems in Docker
        options.addArguments("--disable-dev-shm-usage");
        
        // 3. Bypass OS security model (required for Docker/CI)
        options.addArguments("--no-sandbox");
        
        // 4. (Optional) Set window size to ensure responsive layouts render correctly
        options.addArguments("--window-size=1920,1080");

        // Initialize the driver with these options
        driver = new ChromeDriver(options);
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