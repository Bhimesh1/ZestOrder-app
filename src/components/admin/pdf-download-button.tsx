import { useState, useEffect } from "react"
import { PDFDownloadLink } from "@react-pdf/renderer"
import { Download } from "lucide-react"
import { MasterOrderPDF } from "./pdf-report"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function PDFDownloadButton({ event, totals, orders }: any) {
    const [isClient, setIsClient] = useState(false)

    useEffect(() => {
        setIsClient(true)
    }, [])

    if (!isClient) {
        return (
            <Button disabled>
                <Download strokeWidth={1.8} />
                Export PDF
            </Button>
        )
    }

    const fileName = `MasterOrder_${event.slug}_${new Date().toISOString().split('T')[0]}.pdf`

    // Create a key based on PDF settings to force a fresh render when they change
    const downloadKey = `${event.pdfHeaderTitle}-${event.pdfReportTitle}-${event.pdfAddress}-${event.pdfRestaurantLabel}-${event.pdfSectionTitle}-${event.spiceScale}`

    return (
        <PDFDownloadLink
            key={downloadKey}
            document={<MasterOrderPDF event={event} totals={totals} orders={orders} />}
            fileName={fileName}
            className={cn(buttonVariants())}
        >
            {({ loading }) => (
                <>
                    <Download strokeWidth={1.8} />
                    {loading ? "Preparing PDF…" : "Export PDF"}
                </>
            )}
        </PDFDownloadLink>
    )
}
