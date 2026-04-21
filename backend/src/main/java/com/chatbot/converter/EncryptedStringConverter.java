package com.chatbot.converter;

import com.chatbot.util.EncryptionUtil;
import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * JPA AttributeConverter that automatically encrypts/decrypts sensitive String fields.
 * Apply this to entity fields that contain sensitive data like API keys and tokens.
 *
 * Usage in entity:
 * @Convert(converter = EncryptedStringConverter.class)
 * @Column(name = "api_token")
 * private String apiToken;
 */
@Converter
@Component
public class EncryptedStringConverter implements AttributeConverter<String, String> {

    private final EncryptionUtil encryptionUtil;

    @Autowired
    public EncryptedStringConverter(EncryptionUtil encryptionUtil) {
        this.encryptionUtil = encryptionUtil;
    }

    /**
     * Encrypts the attribute value before storing in the database.
     * @param attribute The plain text value
     * @return Encrypted value
     */
    @Override
    public String convertToDatabaseColumn(String attribute) {
        if (attribute == null) {
            return null;
        }
        return encryptionUtil.encrypt(attribute);
    }

    /**
     * Decrypts the database value when loading the entity.
     * @param dbData The encrypted value from database
     * @return Decrypted plain text value
     */
    @Override
    public String convertToEntityAttribute(String dbData) {
        if (dbData == null) {
            return null;
        }
        return encryptionUtil.decrypt(dbData);
    }
}
