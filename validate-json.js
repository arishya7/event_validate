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

class JSONValidator {
    constructor(options = {}) {
        this.imageDirectory = options.imageDirectory || null;
        this.availableImages = new Set();
        this.validationErrors = [];
        this.warnings = [];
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

    validateJSONFile(filePath) {
        try {
            if (!fs.existsSync(filePath)) {
                throw new Error(`File not found: ${filePath}`);
            }

            const fileContent = fs.readFileSync(filePath, 'utf-8');
            const data = JSON.parse(fileContent);

            if (!Array.isArray(data)) {
                this.validationErrors.push({
                    file: path.basename(filePath),
                    error: 'JSON file must contain an array of objects'
                });
                return false;
            }

            return this.validateData(data, filePath);
        } catch (error) {
            this.validationErrors.push({
                file: path.basename(filePath),
                error: `Parse error: ${error.message}`
            });
            return false;
        }
    }

    validateData(records, filePath) {
        let hasErrors = false;

        records.forEach((record, index) => {
            // Validate categories
            if (record.categories) {
                const categories = Array.isArray(record.categories) 
                    ? record.categories 
                    : [record.categories];
                
                const invalidCategories = categories.filter(cat => !VALID_CATEGORIES.includes(cat));
                
                if (invalidCategories.length > 0) {
                    this.validationErrors.push({
                        file: path.basename(filePath),
                        row: index + 1,
                        id: record.id || 'N/A',
                        field: 'categories',
                        value: JSON.stringify(categories),
                        error: `Invalid categories: ${invalidCategories.join(', ')}. Must be one of: ${VALID_CATEGORIES.join(', ')}`
                    });
                    hasErrors = true;
                }
            }

            // Validate region
            if (record.region && !VALID_REGIONS.includes(record.region)) {
                this.validationErrors.push({
                    file: path.basename(filePath),
                    row: index + 1,
                    id: record.id || 'N/A',
                    field: 'region',
                    value: record.region,
                    error: `Invalid region. Must be one of: ${VALID_REGIONS.join(', ')}`
                });
                hasErrors = true;
            }

            // Validate images
            if (record.images && Array.isArray(record.images)) {
                record.images.forEach(img => {
                    if (img.filename) {
                        if (this.imageDirectory && !this.availableImages.has(img.filename)) {
                            this.validationErrors.push({
                                file: path.basename(filePath),
                                row: index + 1,
                                id: record.id || 'N/A',
                                field: 'images',
                                value: img.filename,
                                error: `Missing image file: ${img.filename} (not found in ${this.imageDirectory})`
                            });
                            hasErrors = true;
                        }
                    } else if (img.local_path) {
                        // Check if local_path exists
                        const fullPath = path.resolve(img.local_path);
                        if (!fs.existsSync(fullPath)) {
                            this.validationErrors.push({
                                file: path.basename(filePath),
                                row: index + 1,
                                id: record.id || 'N/A',
                                field: 'images',
                                value: img.local_path,
                                error: `Missing image file: ${img.local_path} (${img.filename || 'no filename'})`
                            });
                            hasErrors = true;
                        }
                    }
                });
            } else if (record.images && !Array.isArray(record.images)) {
                this.warnings.push({
                    file: path.basename(filePath),
                    row: index + 1,
                    id: record.id || 'N/A',
                    warning: 'images field is not an array'
                });
            }
        });

        return !hasErrors;
    }

    getResults() {
        return {
            isValid: this.validationErrors.length === 0,
            validationErrors: this.validationErrors,
            warnings: this.warnings,
            validationErrorCount: this.validationErrors.length,
            warningCount: this.warnings.length
        };
    }

    printResults() {
        const results = this.getResults();

        console.log('\n=== VALIDATION RESULTS ===\n');
        console.log(`Validation errors: ${results.validationErrorCount}`);
        console.log(`Warnings: ${results.warningCount}`);

        if (results.validationErrors.length > 0) {
            console.log('\n🚫 VALIDATION ERRORS:');
            results.validationErrors.forEach(error => {
                if (error.row) {
                    console.log(`  File: ${error.file}, Row ${error.row} (ID: ${error.id}): ${error.field} = "${error.value}"`);
                    console.log(`    Error: ${error.error}\n`);
                } else {
                    console.log(`  File: ${error.file}: ${error.error}\n`);
                }
            });
        }

        if (results.warnings.length > 0) {
            console.log('\n⚠️  WARNINGS:');
            results.warnings.forEach(warning => {
                if (warning.row) {
                    console.log(`  File: ${warning.file}, Row ${warning.row} (ID: ${warning.id}): ${warning.warning}`);
                } else {
                    console.log(`  File: ${warning.file}: ${warning.warning}`);
                }
            });
        }

        if (results.validationErrorCount === 0) {
            console.log('\n✓ All validations passed!');
        }
    }
}

function showHelp() {
    console.log(`
JSON Validator - Validate JSON files against images and business rules

USAGE:
  node validate-json.js [OPTIONS] [JSON_DIRECTORY]
  node validate-json.js -h|--help

OPTIONS:
  -h, --help            Show this help message
  --image-dir DIR       Directory containing images for filename validation
                       (default: data/images)

ARGUMENTS:
  JSON_DIRECTORY        Directory containing JSON files to validate (default: data)

DESCRIPTION:
  This script validates JSON files containing activity/event data:
  
  VALIDATION:
    - Categories must be one of: ${VALID_CATEGORIES.join(', ')}
    - Regions must be one of: ${VALID_REGIONS.join(', ')}
    - Image filenames must exist in the specified image directory
    - Image local_paths must exist if specified

EXAMPLES:
  node validate-json.js
  node validate-json.js --image-dir ./data/images ./data
  node validate-json.js --help
`);
}

if (require.main === module) {
    const args = process.argv.slice(2);

    // Check for help flags
    if (args.includes('-h') || args.includes('--help')) {
        showHelp();
        process.exit(0);
    }

    // Parse image directory
    const imageDirIndex = args.indexOf('--image-dir');
    const imageDirectory = imageDirIndex !== -1 && args[imageDirIndex + 1] 
        ? args[imageDirIndex + 1] 
        : path.join(process.cwd(), 'data', 'images');

    // Get JSON directory (last non-option argument)
    const jsonDirectory = args.filter(arg => !arg.startsWith('--') && arg !== imageDirectory)[0] 
        || path.join(process.cwd(), 'data');

    const validator = new JSONValidator({ imageDirectory });

    try {
        console.log(`Loading images from: ${imageDirectory}`);
        validator.loadAvailableImages();

        console.log(`\nValidating JSON files in: ${jsonDirectory}`);

        if (!fs.existsSync(jsonDirectory)) {
            console.error(`Error: Directory not found: ${jsonDirectory}`);
            process.exit(1);
        }

        const files = fs.readdirSync(jsonDirectory);
        const jsonFiles = files.filter(file => file.endsWith('.json'));

        if (jsonFiles.length === 0) {
            console.error(`Error: No JSON files found in ${jsonDirectory}`);
            process.exit(1);
        }

        console.log(`Found ${jsonFiles.length} JSON file(s) to validate\n`);

        let allValid = true;
        jsonFiles.forEach(file => {
            const filePath = path.join(jsonDirectory, file);
            console.log(`Validating: ${file}...`);
            const isValid = validator.validateJSONFile(filePath);
            if (!isValid) {
                allValid = false;
            }
        });

        validator.printResults();
        process.exit(allValid ? 0 : 1);
    } catch (error) {
        console.error(`Error: ${error.message}`);
        console.error('Use --help for usage information.');
        process.exit(1);
    }
}

module.exports = JSONValidator;

