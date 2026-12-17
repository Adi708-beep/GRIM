import os
import pandas as pd
import numpy as np
import matplotlib.pyplot as plt
import seaborn as sns


# -------------------------------------------------------------
# 1. LOAD THE DATASET
# -------------------------------------------------------------

# Create output directory if it does not exist
os.makedirs("data", exist_ok=True)

# Load the dataset
df = pd.read_csv("data/enso_monthly_merged_full_season_names.csv")

# Display first five rows
print("FIRST FIVE ROWS:")
print(df.head())

# Display dataset shape
print("\nDATASET SHAPE:")
print(df.shape)

# Display column information
print("\nDATASET INFORMATION:")
df.info()


# -------------------------------------------------------------
# 2. CHECKING MISSING VALUES
# -------------------------------------------------------------

# Count missing values in each column
missing_values = df.isnull().sum()

print("\nMISSING VALUES:")
print(missing_values)

# Calculate missing percentage
missing_percentage = (df.isnull().sum() / len(df)) * 100

print("\nMISSING PERCENTAGE:")
print(missing_percentage.round(2))

# Create a missing values report
missing_report = pd.DataFrame({
    "Missing_Count": missing_values,
    "Missing_Percentage": missing_percentage.round(2)
})

# Save report
missing_report.to_csv(
    "data/missing_values_report.csv",
    index=True
)

print("\nMissing values report saved!")


# -------------------------------------------------------------
# 3. VISUALIZE MISSING VALUES
# -------------------------------------------------------------

# Visualize missing values
plt.figure(figsize=(14, 7))

sns.heatmap(
    df.isnull(),
    cbar=False,
    cmap="viridis",
    yticklabels=False
)

plt.title("Missing Values Heatmap")
plt.xlabel("Columns")
plt.ylabel("Records")

plt.xticks(rotation=45, ha="right")

plt.tight_layout()

plt.savefig(
    "data/missing_values_heatmap.png",
    dpi=300,
    bbox_inches="tight"
)

plt.show()
plt.close()


# -------------------------------------------------------------
# 4. INVESTIGATE MISSING VALUES BEFORE FILLING THEM
# -------------------------------------------------------------

# Find rows containing missing values
missing_rows = df[df.isnull().any(axis=1)]

print("\nROWS CONTAINING MISSING VALUES:")
print(missing_rows)

# Save the missing rows
missing_rows.to_csv(
    "data/rows_with_missing_values.csv",
    index=False
)

print("\nMissing rows saved!")


# -------------------------------------------------------------
# 5. CHECK AND REMOVE DUPLICATE RECORDS
# -------------------------------------------------------------

# Check duplicate year-month combinations
duplicates = df.duplicated(
    subset=["year", "month"],
    keep=False
)

print("\nDUPLICATE RECORDS:")
print(df[duplicates])

print("\nTotal duplicate records:", duplicates.sum())

# Remove duplicates
df = df.drop_duplicates(
    subset=["year", "month"],
    keep="first"
).copy()

print("\nShape after removing duplicates:")
print(df.shape)


# -------------------------------------------------------------
# 6. CORRECT DATA TYPES AND CLEAN TEXT
# -------------------------------------------------------------

# Convert numerical columns into numeric data types

numeric_columns = [
    "year",
    "month",
    "oni_anomaly_c",
    "roni_anomaly_c",
    "soi_3month",
    "heat_content_180w_100w_anomaly_c",
    "nino34_weekly_mean_c",
    "nino34_weekly_weeks_in_mean"
]

for column in numeric_columns:

    if column in df.columns:

        df[column] = pd.to_numeric(
            df[column],
            errors="coerce"
        )


# Clean categorical columns

categorical_columns = [
    "month_name",
    "season_centered_on_month",
    "oni_event_classification",
    "roni_event_classification"
]

for column in categorical_columns:

    if column in df.columns:

        df[column] = (
            df[column]
            .astype("string")
            .str.strip()
        )

        # Convert empty strings into missing values
        df[column] = df[column].replace("", pd.NA)


print("\nUPDATED DATA TYPES:")
print(df.dtypes)


# -------------------------------------------------------------
# 7. CHECK INVALID VALUES
# -------------------------------------------------------------

# Check invalid year and month values

invalid_year = df[
    df["year"].isna() |
    (df["year"] <= 0)
]

invalid_month = df[
    df["month"].isna() |
    (df["month"] < 1) |
    (df["month"] > 12)
]

print("\nINVALID YEARS:")
print(invalid_year)

print("\nINVALID MONTHS:")
print(invalid_month)


# Check negative weeks in mean

invalid_weeks = df[
    df["nino34_weekly_weeks_in_mean"] < 0
]

print("\nINVALID WEEK VALUES:")
print(invalid_weeks)


# Save invalid values report

invalid_report = pd.DataFrame({
    "Invalid_Year_Count": [len(invalid_year)],
    "Invalid_Month_Count": [len(invalid_month)],
    "Negative_Weeks_Count": [len(invalid_weeks)]
})

invalid_report.to_csv(
    "data/invalid_values_report.csv",
    index=False
)

print("\nInvalid values report saved!")


# -------------------------------------------------------------
# 8. CHECK OUTLIERS
# -------------------------------------------------------------

# Select numerical columns for outlier detection

outlier_columns = [
    "oni_anomaly_c",
    "roni_anomaly_c",
    "soi_3month",
    "heat_content_180w_100w_anomaly_c",
    "nino34_weekly_mean_c"
]

outlier_results = []

for column in outlier_columns:

    # Ignore missing values during calculations
    Q1 = df[column].quantile(0.25)
    Q3 = df[column].quantile(0.75)

    IQR = Q3 - Q1

    lower_limit = Q1 - 1.5 * IQR
    upper_limit = Q3 + 1.5 * IQR

    outliers = df[
        (df[column] < lower_limit) |
        (df[column] > upper_limit)
    ]

    outlier_results.append({
        "Column": column,
        "Q1": Q1,
        "Q3": Q3,
        "IQR": IQR,
        "Lower_Limit": lower_limit,
        "Upper_Limit": upper_limit,
        "Outlier_Count": len(outliers)
    })

    print("\nColumn:", column)
    print("Lower limit:", lower_limit)
    print("Upper limit:", upper_limit)
    print("Outlier count:", len(outliers))


# Save outlier report

outlier_report = pd.DataFrame(outlier_results)

outlier_report.to_csv(
    "data/outlier_report.csv",
    index=False
)

print("\nOutlier report saved!")


# -------------------------------------------------------------
# 9. INVESTIGATE OUTLIERS
# -------------------------------------------------------------

# Visualize outliers using boxplots

plt.figure(figsize=(14, 7))

sns.boxplot(
    data=df[outlier_columns]
)

plt.title("Outlier Detection Using Boxplots")
plt.xlabel("Features")
plt.ylabel("Values")

plt.xticks(rotation=45, ha="right")

plt.tight_layout()

plt.savefig(
    "data/outlier_boxplots.png",
    dpi=300,
    bbox_inches="tight"
)

plt.show()
plt.close()


# IMPORTANT:
# Climate data may naturally contain extreme values.
# Do not automatically remove or replace outliers.
# Investigate them before deciding how to handle them.


# -------------------------------------------------------------
# 10. CREATING A PROPER DATE COLUMN
# -------------------------------------------------------------

# Create date column

df["date"] = pd.to_datetime(
    {
        "year": df["year"],
        "month": df["month"],
        "day": 1
    },
    errors="coerce"
)

# Check records with invalid dates

invalid_dates = df[df["date"].isna()]

print("\nINVALID DATE RECORDS:")
print(invalid_dates)

# Save invalid date records

invalid_dates.to_csv(
    "data/invalid_date_records.csv",
    index=False
)


# Sort dataset chronologically

df = df.sort_values(
    by="date",
    na_position="last"
).reset_index(drop=True)

print("\nDATE COLUMN CREATED:")
print(df[["year", "month", "date"]].head(10))


# -------------------------------------------------------------
# 11. CHECK MISSING MONTHLY RECORDS
# -------------------------------------------------------------

# Extract valid dates

valid_dates = df["date"].dropna()

if not valid_dates.empty:

    # Generate expected monthly date range
    expected_dates = pd.date_range(
        start=valid_dates.min(),
        end=valid_dates.max(),
        freq="MS"
    )

    # Find missing monthly dates
    missing_dates = expected_dates.difference(
        pd.DatetimeIndex(valid_dates)
    )

    print("\nMISSING MONTHLY DATES:")
    print(missing_dates)

    print(
        "\nTotal missing monthly records:",
        len(missing_dates)
    )

    # Save missing dates report
    pd.DataFrame({
        "Missing_Date": missing_dates
    }).to_csv(
        "data/missing_monthly_dates.csv",
        index=False
    )


# -------------------------------------------------------------
# 12. FINAL MISSING VALUES INVESTIGATION
# -------------------------------------------------------------

# Count missing values after cleaning

final_missing_values = df.isnull().sum()

# Calculate missing percentage

final_missing_percentage = (
    df.isnull().sum() / len(df)
) * 100

print("\nFINAL MISSING VALUES:")
print(final_missing_values)

print("\nFINAL MISSING PERCENTAGE:")
print(final_missing_percentage.round(2))


# Create final missing values report

final_missing_report = pd.DataFrame({
    "Missing_Count": final_missing_values,
    "Missing_Percentage": final_missing_percentage.round(2)
})

# Save final report

final_missing_report.to_csv(
    "data/final_missing_values_report.csv",
    index=True
)


# -------------------------------------------------------------
# 13. SAVE THE CLEANED DATASET
# -------------------------------------------------------------

# Save cleaned dataset

df.to_csv(
    "data/enso_cleaned.csv",
    index=False
)

print("\n======================================")
print("DATA PREPROCESSING COMPLETED")
print("======================================")

print("\nFinal dataset shape:", df.shape)

print("\nTotal records:", len(df))

print("\nTotal columns:", len(df.columns))

print("\nRemaining missing values:")
print(df.isnull().sum())

print("\nCleaned dataset saved successfully!")

print("\nGenerated files:")
print("1. enso_cleaned.csv")
print("2. missing_values_report.csv")
print("3. final_missing_values_report.csv")
print("4. rows_with_missing_values.csv")
print("5. invalid_values_report.csv")
print("6. invalid_date_records.csv")
print("7. missing_monthly_dates.csv")
print("8. outlier_report.csv")
print("9. missing_values_heatmap.png")
print("10. outlier_boxplots.png")