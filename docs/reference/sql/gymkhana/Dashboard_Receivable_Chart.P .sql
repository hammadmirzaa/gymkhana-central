-- =============================================
-- Author:		<Author,,Name>
-- Create date: <Create Date,,>
-- Description:	<Description,,>
-- =============================================
CREATE PROCEDURE Dashboard_Receivable_Chart 
	AS
BEGIN
	SELECT
    Criteria,
    COUNT(memberId) AS Total,	
    SUM(Bal) AS Balance
FROM
    (
        SELECT
            memberId,
            totalbill - payment AS Bal,
            CASE
			   WHEN totalbill - payment BETWEEN 1 AND 9999 THEN '1k'
			    WHEN totalbill - payment BETWEEN 10000 AND 19999 THEN '20k'
				WHEN totalbill - payment BETWEEN 20000 AND 49999 THEN '50k'
				 WHEN totalbill - payment BETWEEN 50000 AND 79999 THEN '80k'
				 WHEN totalbill - payment BETWEEN 80000 AND 99999 THEN '100k'
                WHEN totalbill - payment >= 100000 THEN '>100k'
				ElSE 'others'
                --WHEN totalbill - payment BETWEEN 80000 AND 99999 THEN '100k'
               -- WHEN totalbill - payment BETWEEN 50000 AND 79999 THEN '80k'
                --WHEN totalbill - payment BETWEEN 20000 AND 49999 THEN '50k'
               -- WHEN totalbill - payment BETWEEN 10000 AND 19999 THEN '20k'
                --WHEN totalbill - payment BETWEEN 1 AND 9999 THEN '1k'
            END AS Criteria
        FROM
            tblBillingMains
        WHERE
            billingMonth = 8
            AND billingYear = 2023
    ) AS Subquery
GROUP BY
    Criteria
ORDER BY
    Criteria;

END
