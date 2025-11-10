const { parse } = require('csv/sync');
const fs = require('fs');
const path = require('path');

const VALID_CATEGORIES = [
    'Attraction',
    'Mall related',
    'Indoor Playground',
    'Kids-friendly dining',
    'Outdoor Playground'
];

const VALID_REGIONS = [
    'West',
    'Central',
    'East',
    'North',
    'North-East',
    'West Region',
    'Central Region',
    'East Region',
    'North Region',
    'North-East Region'
];

class CSVValidator {
    constructor(options = {}) {
        this.options = {
            delimiter: ',',
            quote: '"',
            escape: '"',
            skipEmptyLines: true,
            columns: true,
            ...options
        };
        this.structuralErrors = [];
        this.validationErrors = [];
        this.warnings = [];
        this.planningAreas = new Set();
        this.regions = new Set();
        this.categories = new Set();
        this.imageDirectory = options.imageDirectory || null;
        this.availableImages = new Set();
    }

    validateFile(filePath) {
        try {
            if (!fs.existsSync(filePath)) {
                throw new Error(`File not found: ${filePath}`);
            }

            const fileContent = fs.readFileSync(filePath, 'utf-8');
            return this.validateContent(fileContent);
        } catch (error) {
            this.structuralErrors.push(`File validation error: ${error.message}`);
            return false;
        }
    }

    validateContent(content) {
        try {
            this.structuralErrors = [];
            this.validationErrors = [];
            this.warnings = [];

            if (!content || content.trim().length === 0) {
                this.structuralErrors.push('CSV content is empty');
                return false;
            }

            const records = parse(content, this.options);

            if (records.length === 0) {
                this.warnings.push('No data rows found');
                return true;
            }

            if (this.imageDirectory) {
                this.loadAvailableImages();
            }

            this.validateStructure(records);
            this.validateBusinessRules(records);

            return this.structuralErrors.length === 0;
        } catch (error) {
            this.structuralErrors.push(`Parse error: ${error.message}`);
            return false;
        }
    }

    loadAvailableImages() {
        this.availableImages.clear();

        if (!this.imageDirectory || !fs.existsSync(this.imageDirectory)) {
            this.warnings.push(`Image directory not found: ${this.imageDirectory}`);
            return;
        }

        try {
            const files = fs.readdirSync(this.imageDirectory);
            const imageExtensions = ['.jpg', '.jpeg', '.png', '.webp'];

            files.forEach(file => {
                const ext = path.extname(file).toLowerCase();
                if (imageExtensions.includes(ext)) {
                    this.availableImages.add(file);
                }
            });

            console.log(`Found ${this.availableImages.size} image files in ${this.imageDirectory}`);
        } catch (error) {
            this.warnings.push(`Error reading image directory: ${error.message}`);
        }
    }

    validateStructure(records) {
        if (records.length === 0) return;

        const firstRowKeys = Object.keys(records[0]);

        for (let i = 0; i < records.length; i++) {
            const currentRowKeys = Object.keys(records[i]);

            if (currentRowKeys.length !== firstRowKeys.length) {
                this.structuralErrors.push(`Row ${i + 1}: Column count mismatch. Expected ${firstRowKeys.length}, got ${currentRowKeys.length}`);
            }

            const missingColumns = firstRowKeys.filter(key => !currentRowKeys.includes(key));
            if (missingColumns.length > 0) {
                this.structuralErrors.push(`Row ${i + 1}: Missing columns: ${missingColumns.join(', ')}`);
            }
        }

        records.forEach((record, index) => {
            Object.entries(record).forEach(([column, value]) => {
                if (value === null || value === undefined) {
                    this.warnings.push(`Row ${index + 1}, Column '${column}': Null or undefined value`);
                }

                if (typeof value === 'string' && value.trim() === '') {
                    this.warnings.push(`Row ${index + 1}, Column '${column}': Empty string value`);
                }
            });
        });
    }

    validateBusinessRules(records) {
        const imageFiles = [];

        records.forEach((record, index) => {
            if (record.planning_area) this.planningAreas.add(record.planning_area);
            if (record.region) this.regions.add(record.region);
            if (record.categories) this.categories.add(record.categories);

            if (record.categories) {
                const categories = record.categories.split(',').map(cat => cat.trim());
                const invalidCategories = categories.filter(cat => !VALID_CATEGORIES.includes(cat));
                
                if (invalidCategories.length > 0) {
                    this.validationErrors.push({
                        row: index + 1,
                        id: record.id,
                        field: 'categories',
                        value: record.categories,
                        error: `Invalid categories: ${invalidCategories.join(', ')}. Must be one of: ${VALID_CATEGORIES.join(', ')}`
                    });
                }
            }

            if (record.region && !VALID_REGIONS.includes(record.region)) {
                this.validationErrors.push({
                    row: index + 1,
                    id: record.id,
                    field: 'region',
                    value: record.region,
                    error: `Invalid region. Must be one of: ${VALID_REGIONS.join(', ')}`
                });
            }

            if (record.images) {
                try {
                    const images = JSON.parse(record.images);
                    images.forEach(img => {
                        if (this.imageDirectory && img.filename) {
                            if (!this.availableImages.has(img.filename)) {
                                this.validationErrors.push({
                                    row: index + 1,
                                    id: record.id,
                                    field: 'images',
                                    value: img.filename,
                                    error: `Missing image file: ${img.filename} (not found in ${this.imageDirectory})`
                                });
                            }
                        } else if (img.local_path) {
                            imageFiles.push(img.local_path);
                            const fullPath = path.resolve(img.local_path);
                            if (!fs.existsSync(fullPath)) {
                                this.validationErrors.push({
                                    row: index + 1,
                                    id: record.id,
                                    field: 'images',
                                    value: img.local_path,
                                    error: `Missing image file: ${img.local_path} (${img.filename || 'no filename'})`
                                });
                            }
                        }
                    });
                } catch (e) {
                    this.validationErrors.push({
                        row: index + 1,
                        id: record.id,
                        field: 'images',
                        value: record.images,
                        error: 'Invalid JSON in images field'
                    });
                }
            }
        });
    }

    getResults() {
        return {
            isValid: this.structuralErrors.length === 0,
            structuralErrors: this.structuralErrors,
            validationErrors: this.validationErrors,
            warnings: this.warnings,
            structuralErrorCount: this.structuralErrors.length,
            validationErrorCount: this.validationErrors.length,
            warningCount: this.warnings.length,
            planningAreas: Array.from(this.planningAreas),
            regions: Array.from(this.regions),
            categories: Array.from(this.categories)
        };
    }

    printResults() {
        const results = this.getResults();

        console.log('=== VALIDATION ERRORS ===\n');
        console.log(`Structural errors: ${results.structuralErrorCount}`);
        console.log(`Business rule errors: ${results.validationErrorCount}`);
        console.log(`Warnings: ${results.warningCount}`);

        if (results.structuralErrors.length > 0) {
            console.log('\n🚫 STRUCTURAL ERRORS:');
            results.structuralErrors.forEach(error => console.log(`  - ${error}`));
        }

        if (results.validationErrors.length > 0) {
            console.log('\nBUSINESS RULE VIOLATIONS:');
            results.validationErrors.forEach(error => {
                console.log(`  Row ${error.row} (ID: ${error.id}): ${error.field} = "${error.value}"`);
                console.log(`    Error: ${error.error}\n`);
            });
        }

        if (results.warnings.length > 0) {
            console.log('⚠️  WARNINGS:');
            results.warnings.forEach(warning => console.log(`  - ${warning}`));
        }

        if (results.structuralErrorCount === 0 && results.validationErrorCount === 0) {
            console.log('✓ All validations passed!');
        }
    }
}

function showHelp() {
    console.log(`
CSV Validator - Comprehensive CSV validation with business rules

USAGE:
  node validate-csv.js [OPTIONS] [CSV_FILE]
  node validate-csv.js -h|--help

OPTIONS:
  -h, --help            Show this help message
  --struct-only         Only perform structural validation (skip business rules)
  --business-only       Only perform business rule validation (skip structural checks)
  --image-dir DIR       Directory containing images for filename validation

ARGUMENTS:
  CSV_FILE              Path to the CSV file to validate (default: data.csv)

DESCRIPTION:
  This script performs comprehensive CSV validation including:
  
  STRUCTURAL VALIDATION:
    - File format and parsing
    - Column consistency across rows
    - Missing columns detection
    - Empty/null value warnings
  
  BUSINESS RULE VALIDATION:
    - Categories must be one of: ${VALID_CATEGORIES.join(', ')}
    - Regions must be one of: ${VALID_REGIONS.join(', ')}
    - JSON format validation in images field
    - Image file existence verification (filename-based if --image-dir specified)

EXAMPLES:
  node validate-csv.js data.csv
  node validate-csv.js --image-dir ./images data.csv
  node validate-csv.js --struct-only data.csv
  node validate-csv.js --help
`);
}

if (require.main === module) {
    const args = process.argv.slice(2);

    // Check for help flags
    if (args.length === 0 || args.includes('-h') || args.includes('--help')) {
        showHelp();
        process.exit(0);
    }

    // Parse options
    const structOnly = args.includes('--struct-only');
    const businessOnly = args.includes('--business-only');

    // Parse image directory
    const imageDirIndex = args.indexOf('--image-dir');
    const imageDirectory = imageDirIndex !== -1 && args[imageDirIndex + 1] ? args[imageDirIndex + 1] : null;

    // Get file path (last non-option argument)
    const filePath = args.filter(arg => !arg.startsWith('--') && arg !== imageDirectory)[0] || 'data.csv';

    const validator = new CSVValidator({ imageDirectory });

    try {
        console.log(`Validating CSV file: ${filePath}`);
        const isValid = validator.validateFile(filePath);

        // Override validation methods based on flags
        if (structOnly) {
            validator.validationErrors = [];
        } else if (businessOnly) {
            validator.structuralErrors = [];
            validator.warnings = [];
        }

        validator.printResults();
        process.exit(isValid ? 0 : 1);
    } catch (error) {
        console.error(`Error: ${error.message}`);
        console.error('Use --help for usage information.');
        process.exit(1);
    }
}

module.exports = CSVValidator;
